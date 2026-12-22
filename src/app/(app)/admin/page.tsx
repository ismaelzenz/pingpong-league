import { requireAdminSession } from '@/lib/auth/session'
import { db } from '@/lib/db'
import { tournaments, participants, users, matchdays, games, eloGames, eloGamePlayers } from '@/lib/db/schema'
import { eq, and, lt, inArray, count } from 'drizzle-orm'
import { todayISO } from '@/lib/dates'
import { SETTINGS, getBoolSetting } from '@/lib/services/settings'
import { WHATS_NEW } from '@/lib/domain/whatsNew'
import { UNPLAYED_STATUSES } from '@/lib/domain/gameStatus'
import AdminTabs, { parseAdminTab } from '@/components/admin/AdminTabs'
import PlayersSection from '@/components/admin/PlayersSection'
import SeasonSection from '@/components/admin/SeasonSection'
import ToolsSection from '@/components/admin/ToolsSection'

export const dynamic = 'force-dynamic'

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await requireAdminSession()

  const params = await searchParams
  const tab = parseAdminTab(params.tab)
  const t = Array.isArray(params.t) ? params.t[0] : params.t

  // Two parallel batches: what doesn't depend on which tournament is selected, then what does.
  const [allTournaments, whatsNewEnabled, allAccounts, homePlayers, awayPlayers, casualPlayers, casualLoggers] = await Promise.all([
    db.select().from(tournaments).orderBy(tournaments.createdAt),
    getBoolSetting(SETTINGS.whatsNewEnabled),
    // One read of the users table serves the account list, the add-player picker and the
    // "what's new" dismissal count.
    db.select({ id: users.id, name: users.name, email: users.email, archivedAt: users.archivedAt, seen: users.whatsNewSeen })
      .from(users).orderBy(users.name),
    // Which users have any game history — league or casual ELO. They can't be account-deleted
    // (the API refuses); they're archived with Mark as left instead.
    db.selectDistinct({ id: games.homePlayerId }).from(games),
    db.selectDistinct({ id: games.awayPlayerId }).from(games),
    db.selectDistinct({ id: eloGamePlayers.userId }).from(eloGamePlayers),
    db.selectDistinct({ id: eloGames.submittedBy }).from(eloGames),
  ])
  const usersInGames = new Set<number>([...homePlayers, ...awayPlayers, ...casualPlayers, ...casualLoggers].map(r => r.id))
  const activeAccounts = allAccounts.filter(u => !u.archivedAt)

  const manageable = allTournaments.filter(x => x.status !== 'finished')
  const finished = allTournaments.filter(x => x.status === 'finished')

  // Which tournament is being managed: the one named in ?t= (if still manageable),
  // otherwise the live one, otherwise the first non-finished.
  const requestedId = t ? parseInt(t) : NaN
  const selected =
    manageable.find(x => x.id === requestedId) ??
    manageable.find(x => x.isLive) ??
    manageable[0] ??
    null

  // "What's new" banner state: the league-wide switch, plus how many members have dismissed the
  // current note (which is what "show again" would undo).
  const whatsNewDismissed = activeAccounts.filter(m => m.seen === WHATS_NEW.version).length

  const today = todayISO()
  const [selectedRecordedGames, overdueMatchdays, participantsWithProfiles] = await Promise.all([
    // Results already on the books for this season — what's at stake if ELO is switched on midway.
    selected
      ? db.select({ n: count() }).from(games)
          .where(and(eq(games.tournamentId, selected.id), eq(games.status, 'confirmed')))
          .then(r => r[0]?.n ?? 0)
      : 0,
    // Matchdays that have ended but still have unplayed games — counted in one grouped query.
    selected?.status === 'active'
      ? db.select({ id: matchdays.id, number: matchdays.number, count: count() })
          .from(matchdays)
          .innerJoin(games, eq(games.matchdayId, matchdays.id))
          .where(and(
            eq(matchdays.tournamentId, selected.id),
            lt(matchdays.weekEnd, today),
            inArray(games.status, [...UNPLAYED_STATUSES]),
          ))
          .groupBy(matchdays.id, matchdays.number)
          .orderBy(matchdays.number)
      : [],
    selected
      ? db.select({ participant: participants, user: users })
          .from(participants)
          .leftJoin(users, eq(users.id, participants.userId))
          .where(eq(participants.tournamentId, selected.id))
          .orderBy(participants.joinedAt)
      : [],
  ])

  // userId → participant row id in the selected tournament (drives "In tournament" and the
  // Unenroll / Eliminate buttons in the player list).
  const participantIdByUser = new Map(participantsWithProfiles.map(p => [p.participant.userId, p.participant.id]))

  // Users with an account who aren't yet in the selected tournament — eligible to be added
  // by an admin (during registration, since self-join is disabled, or mid-season).
  let eligibleUsers: { id: number; name: string; email: string }[] = []
  if (selected && selected.status !== 'finished') {
    eligibleUsers = activeAccounts.filter(u => !participantIdByUser.has(u.id)).sort((a, b) => a.name.localeCompare(b.name))
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold">Admin Panel</h1>
          <p className="text-muted-foreground">Manage tournaments and participants</p>
        </div>
        <AdminTabs active={tab} tournamentId={selected?.id} />
      </div>

      {tab === 'season' && (
        <SeasonSection
          manageable={manageable}
          finished={finished}
          selected={selected}
          overdueMatchdays={overdueMatchdays}
          participantCount={participantsWithProfiles.length}
          recordedGames={selectedRecordedGames}
          whatsNewEnabled={whatsNewEnabled}
          whatsNewDismissed={whatsNewDismissed}
          totalMembers={activeAccounts.length}
        />
      )}

      {tab === 'players' && (
        <PlayersSection
          selected={selected}
          accounts={allAccounts}
          participantIdByUser={participantIdByUser}
          usersInGames={usersInGames}
          eligibleUsers={eligibleUsers}
        />
      )}

      {tab === 'tools' && <ToolsSection />}
    </div>
  )
}
