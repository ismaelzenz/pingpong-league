import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { requireSession } from '@/lib/auth/session'
import { db } from '@/lib/db'
import { games, users, matchdays } from '@/lib/db/schema'
import { eq, inArray, or, and, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { computeScoreboard } from '@/lib/data/scoreboard'
import { getDisplayTournament } from '@/lib/data/tournaments'
import { computePlayerForm } from '@/lib/domain/playerStats'
import { perspective } from '@/lib/domain/gameResult'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import GameCard from '@/components/game/GameCard'
import { FINISHED_STATUSES, UNPLAYED_STATUSES, isFinished } from '@/lib/domain/gameStatus'
import Disclosure from '@/components/common/Disclosure'
import BackLink from '@/components/common/BackLink'
import ResultChip from '@/components/common/ResultChip'
import PlayerStatsCard from '@/components/player/PlayerStatsCard'
import ProfileHeader from '@/components/player/ProfileHeader'
import RecentGames from '@/components/player/RecentGames'
import { loadPlayerElo } from '@/lib/data/elo'
import { overdueLabel, todayISO } from '@/lib/dates'
import SectionCard from '@/components/common/SectionCard'
import { resultDotClass } from '@/components/player/FormDots'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function PlayerProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await requireSession()

  const playerId = parseInt(id)
  if (Number.isNaN(playerId)) notFound()
  // Your own avatar links to your editable profile instead.
  if (playerId === session.userId) redirect('/profile')

  // One parallel batch: the player, everything about the season on show (which waits only on
  // picking the tournament), and their ELO card.
  const opponent = alias(users, 'opponent')
  const mine = or(eq(games.homePlayerId, playerId), eq(games.awayPlayerId, playerId))
  const opponentOn = sql`${opponent.id} = CASE WHEN ${games.homePlayerId} = ${playerId} THEN ${games.awayPlayerId} ELSE ${games.homePlayerId} END`
  const [player, season, elo] = await Promise.all([
    db.select({ id: users.id, name: users.name, email: users.email, avatarColor: users.avatarColor })
      .from(users).where(eq(users.id, playerId)).then(r => r[0] ?? null),
    getDisplayTournament().then(async tournament => {
      if (!tournament) return null
      return Promise.all([
        computeScoreboard(tournament.id),
        // All of this player's finished games, with the opponent's name and matchday number.
        db.select({ game: games, opponentName: opponent.name, matchdayNumber: matchdays.number })
          .from(games)
          .leftJoin(opponent, opponentOn)
          .leftJoin(matchdays, eq(matchdays.id, games.matchdayId))
          .where(and(eq(games.tournamentId, tournament.id), mine, inArray(games.status, [...FINISHED_STATUSES])))
          .orderBy(games.confirmedAt),
        // Scheduled games between the two of you that haven't been played yet.
        db.select({ id: games.id, status: games.status, isCatchUp: games.isCatchUp, matchdayNumber: matchdays.number, weekEnd: matchdays.weekEnd })
          .from(games)
          .leftJoin(matchdays, eq(matchdays.id, games.matchdayId))
          .where(and(
            eq(games.tournamentId, tournament.id),
            inArray(games.status, [...UNPLAYED_STATUSES]),
            or(
              and(eq(games.homePlayerId, playerId), eq(games.awayPlayerId, session.userId)),
              and(eq(games.homePlayerId, session.userId), eq(games.awayPlayerId, playerId)),
            ),
          ))
          .orderBy(games.matchdayId),
        // This player's catch-up games (owed games that live outside the regular matchday grid,
        // so they never appear in any matchday). Surfacing them here lets an admin open one and
        // forfeit/postpone it — otherwise there's no way to reach a catch-up game.
        db.select({ game: games, opponentName: opponent.name, opponentColor: opponent.avatarColor })
          .from(games)
          .leftJoin(opponent, opponentOn)
          .where(and(eq(games.tournamentId, tournament.id), eq(games.isCatchUp, true), mine))
          .orderBy(games.id),
      ])
    }),
    loadPlayerElo(playerId),
  ])
  if (!player) notFound()

  const [scores, playerRows, upcomingH2H, catchUpRows] = season ?? [[], [], [], []]
  const today = todayISO()
  const stats = scores.find(s => s.userId === playerId)
  const rank = scores.findIndex(s => s.userId === playerId)
  const playerGames = playerRows.map(r => r.game)

  // Build a per-game view from this player's perspective.
  const results = playerRows.map(({ game: g, opponentName, matchdayNumber }) => {
    const { isHome, mySets, oppSets, won, forfeited } = perspective(g, playerId)
    const opponentId = isHome ? g.awayPlayerId : g.homePlayerId
    return {
      gameId: g.id,
      opponentId,
      opponentName: opponentName ?? '—',
      matchdayNumber: matchdayNumber ?? '?',
      theirSets: mySets,
      oppSets,
      won,
      forfeited,
    }
  }).reverse() // most recent first (confirmedAt asc → reverse)

  // Head-to-head = the subset of finished games against the current user.
  const h2h = results.filter(r => r.opponentId === session.userId)
  const playerWins = h2h.filter(r => r.won).length
  const myWins = h2h.length - playerWins

  const catchUpGames = catchUpRows.map(({ game: g, opponentName, opponentColor }) => ({
    ...g,
    homePlayer: g.homePlayerId === playerId ? player : { id: g.homePlayerId, name: opponentName ?? '—', avatarColor: opponentColor },
    awayPlayer: g.awayPlayerId === playerId ? player : { id: g.awayPlayerId, name: opponentName ?? '—', avatarColor: opponentColor },
  }))

  // Still-to-play first and always in view; recorded ones fold away — they're history by now.
  const catchUpPending = catchUpGames.filter(g => !isFinished(g.status))
  const catchUpRecorded = catchUpGames.filter(g => isFinished(g.status))

  const playerForm = computePlayerForm(playerGames, playerId)

  return (
    <div className="space-y-6">
      <BackLink href="/scoreboard">Scoreboard</BackLink>

      <ProfileHeader
        player={player}
        league={stats ? { rank: rank + 1, of: scores.length, points: stats.points } : null}
        elo={elo.entry ? { rating: elo.entry.rating, rank: elo.rank, of: elo.of, peak: elo.entry.peak } : null}
      />

      {/* Two columns from lg: their season on the left, you-and-them on the right. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="space-y-6">
          {stats ? (
            <PlayerStatsCard stats={stats} form={playerForm} />
          ) : (
            <Card>
              <CardContent className="pt-6 text-center text-sm text-muted-foreground py-6">
                No stats yet — this player isn&apos;t in the current tournament.
              </CardContent>
            </Card>
          )}

          <RecentGames playerId={playerId} viewerId={session.userId} elo={elo.recent} league={playerRows} />
        </div>

        <div className="space-y-6">
          <SectionCard title="Head-to-head vs you" compact>
            {h2h.length === 0 && upcomingH2H.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-2">
                You haven&apos;t played each other yet, and no games are scheduled.
              </p>
            ) : (
              <>
                {h2h.length > 0 && (
                  <>
                    <div className="flex items-center justify-center gap-6 mb-4">
                      <div className="text-center">
                        <p className="text-3xl font-black text-green-600">{myWins}</p>
                        <p className="text-xs text-muted-foreground">You</p>
                      </div>
                      <span className="text-muted-foreground text-lg">–</span>
                      <div className="text-center">
                        <p className="text-3xl font-black text-red-500">{playerWins}</p>
                        <p className="text-xs text-muted-foreground">{player.name.split(' ')[0]}</p>
                      </div>
                    </div>
                    {h2h.length > 1 && (
                      <div className="flex items-center justify-center gap-1 mb-4" title="Your results in this rivalry, oldest to newest">
                        {[...h2h].reverse().map(r => {
                          const youWon = !r.forfeited && r.oppSets > r.theirSets
                          return <span key={r.gameId} className={cn(resultDotClass(youWon ? 'W' : 'L'), 'h-4 w-4 text-[9px]')} title={`${r.oppSets}–${r.theirSets}`}>{youWon ? 'W' : 'L'}</span>
                        })}
                      </div>
                    )}
                    <Separator className="mb-3" />
                    <div className="space-y-2">
                      {h2h.map(r => {
                        // `won` is from the viewed player's perspective; flip it for you.
                        const youWon = !r.forfeited && r.oppSets > r.theirSets
                        return (
                          <Link key={r.gameId} href={`/games/${r.gameId}`} className="flex items-center justify-between text-sm hover:bg-muted/40 -mx-2 px-2 py-1 rounded-md transition-colors">
                            <div className="flex items-center gap-2">
                              <ResultChip won={youWon} className="text-xs" />
                              <span className="text-muted-foreground">{r.forfeited ? 'Forfeit' : 'Result'}</span>
                            </div>
                            <div className="flex items-center gap-3 text-muted-foreground">
                              <span className="font-mono font-bold text-foreground">{r.oppSets} – {r.theirSets}</span>
                              <span className="text-xs w-12 text-right shrink-0">MD {r.matchdayNumber}</span>
                            </div>
                          </Link>
                        )
                      })}
                    </div>
                  </>
                )}

                {upcomingH2H.length > 0 && (
                  <>
                    {h2h.length > 0 && <Separator className="my-3" />}
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">To play</p>
                    <div className="space-y-2">
                      {upcomingH2H.map(g => {
                        // A game whose week has passed is owed, not "scheduled" — say how late it is.
                        const overdue = g.isCatchUp || (g.weekEnd != null && g.weekEnd < today)
                        const label = g.status === 'postponed' ? 'Postponed'
                          : overdue ? (g.weekEnd ? overdueLabel(g.weekEnd).text : 'Catch-up')
                          : 'Scheduled'
                        return (
                          <Link key={g.id} href={`/games/${g.id}`} className="flex items-center justify-between text-sm hover:bg-muted/40 -mx-2 px-2 py-1 rounded-md transition-colors">
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs bg-muted text-muted-foreground">{overdue ? '⏳' : '📅'}</span>
                              <span className={overdue ? 'font-medium text-orange-600 dark:text-orange-400' : 'text-muted-foreground'}>{label}</span>
                            </div>
                            <span className="text-xs text-muted-foreground">{g.isCatchUp ? 'Catch-up' : `MD ${g.matchdayNumber ?? '?'}`}</span>
                          </Link>
                        )
                      })}
                    </div>
                  </>
                )}
              </>
            )}
          </SectionCard>

          {catchUpGames.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Catch-up games</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Owed games outside the regular matchdays. Open one to see or change its result.
                </p>
                <p className="text-xs font-medium text-muted-foreground tabular-nums">
                  {catchUpPending.length} to play · {catchUpRecorded.length} recorded
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                {catchUpPending.map(g => (
                  <GameCard key={g.id} game={g} currentUserId={session.userId} />
                ))}
                {catchUpRecorded.length > 0 && (
                  <Disclosure label={`Show ${catchUpRecorded.length} recorded`} closeLabel="Hide recorded">
                    <div className="space-y-3">
                      {catchUpRecorded.map(g => (
                        <GameCard key={g.id} game={g} currentUserId={session.userId} />
                      ))}
                    </div>
                  </Disclosure>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
