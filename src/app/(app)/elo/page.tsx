import { requireSession } from '@/lib/auth/session'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { asc, isNull } from 'drizzle-orm'
import { computeEloStandings, computeEloTimelines, listEloGames } from '@/lib/data/elo'
import { START_ELO } from '@/lib/domain/elo'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import PlayerAvatar from '@/components/player/PlayerAvatar'
import EmptyState from '@/components/common/EmptyState'
import { showElo } from '@/lib/utils'
import EloTimeline from '@/components/elo/EloTimeline'
import RecordEloGamePanel from '@/components/elo/RecordEloGamePanel'
import TabLinks from '@/components/common/TabLinks'
import EloLedgerTable from '@/components/elo/EloLedgerTable'
import EloStandingsTable from '@/components/elo/EloStandingsTable'
import { TrendingUp } from 'lucide-react'
import DeltaText from '@/components/common/DeltaText'
import SectionCard from '@/components/common/SectionCard'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'ELO ratings' }

const LEDGER_LIMIT = 400

/**
 * Two tabs, picked by `?view=`: **Ratings** (your card, the chart, the table) and **Games** (the
 * full points ledger, where casual games can also be corrected). Each loads only what it shows; the ledger is the heavy part.
 */
export default async function EloPage({ searchParams }: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const session = await requireSession()
  const { view: rawView } = await searchParams
  const view = (Array.isArray(rawView) ? rawView[0] : rawView) === 'games' ? 'games' : 'ratings'
  const showGames = view === 'games'

  const [standings, timelines, ledgerGames, everyone] = await Promise.all([
    computeEloStandings(),
    showGames ? Promise.resolve([]) : computeEloTimelines(),
    showGames ? listEloGames({ limit: LEDGER_LIMIT }) : Promise.resolve([]),
    // The active members feed the "Record a game" player picker.
    db.select({ id: users.id, name: users.name, email: users.email }).from(users)
      .where(isNull(users.archivedAt)).orderBy(asc(users.name)),
  ])
  const myRank = standings.findIndex(s => s.userId === session.userId)
  const me = myRank >= 0 ? standings[myRank] : null

  // Open the chart on the reader plus the top of the table — a comparison that's worth
  // something before they've touched anything.
  const initialSelection = [
    ...(me ? [me.userId] : []),
    ...standings.filter(s => s.userId !== session.userId).slice(0, 3).map(s => s.userId),
  ]

  const chartSeries = timelines.map(t => ({ userId: t.userId, name: t.name, avatarColor: t.avatarColor, points: t.points }))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <TrendingUp className="w-6 h-6" /> ELO ratings
        </h1>
        <p className="text-muted-foreground">
          One lifetime rating per player, across every season and every casual game. Everyone starts at {START_ELO}.
        </p>
      </div>

      <RecordEloGamePanel members={everyone} me={{ id: session.userId, name: session.name }}>
        <TabLinks
          label="ELO sections"
          tabs={[
            { href: '/elo', label: 'Ratings', active: !showGames },
            { href: '/elo?view=games', label: 'Games', active: showGames },
          ]}
        />
      </RecordEloGamePanel>

      {!showGames && (standings.length === 0 ? (
        <EmptyState
          emoji="📈"
          title="No rated games yet"
          hint={`Ratings appear as soon as the first result is in. Everyone starts at ${START_ELO}.`}
        />
      ) : (
        <>
          {me && (
            <Card className="me-card">
              <CardContent className="py-4 flex items-center gap-4">
                <PlayerAvatar name={me.name} avatarColor={me.avatarColor} className="h-12 w-12" fallbackClassName="text-sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide me-text">Your rating</p>
                  <p className="text-3xl font-black leading-tight tabular-nums">{showElo(me.rating)}</p>
                </div>
                <div className="text-right text-sm space-y-0.5 shrink-0">
                  <p className="text-muted-foreground">Rank <span className="font-semibold text-foreground">#{myRank + 1}</span> of {standings.length}</p>
                  <p className="text-muted-foreground">{me.wins}W – {me.losses}L</p>
                  {me.lastDelta != null && <p className="text-muted-foreground">Last game <DeltaText value={me.lastDelta} /></p>}
                </div>
              </CardContent>
            </Card>
          )}

          <EloTimeline series={chartSeries} initial={initialSelection} />

          {/* overflow-visible: a clipping card would stop the table's heading from sticking. */}
          <SectionCard title="ELO scoreboard" compact className="overflow-visible" contentClassName="p-0">
            <EloStandingsTable standings={standings} currentUserId={session.userId} />
          </SectionCard>
        </>
      ))}

      {showGames && ledgerGames.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Points won &amp; lost</CardTitle>
            <p className="text-sm text-muted-foreground">
              Every rated game and what it did to each player&apos;s rating. Newest first.
            </p>
          </CardHeader>
          <CardContent>
            <EloLedgerTable
              games={ledgerGames}
              currentUserId={session.userId}
              isAdmin={session.isAdmin}
              truncated={ledgerGames.length >= LEDGER_LIMIT}
            />
          </CardContent>
        </Card>
      )}

      <p className="text-xs text-muted-foreground text-center">
        GP = rated games · Peak = highest rating reached · Last = points from the most recent game
        <br />
        Only who won moves a rating — 2–0 and 2–1 are worth the same. Forfeits aren&apos;t rated.
      </p>
    </div>
  )
}
