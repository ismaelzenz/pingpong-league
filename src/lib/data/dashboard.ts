import { db } from '@/lib/db'
import { games, users, matchdays } from '@/lib/db/schema'
import { eq, or, inArray, and, gte } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { computeStandingsWithMovement } from '@/lib/data/standings'
import { todayISO } from '@/lib/dates'
import { UNPLAYED_STATUSES, isFinished, isUnplayed } from '@/lib/domain/gameStatus'
import { perspective } from '@/lib/domain/gameResult'
import type { MatchdayRowData, MyMatchday } from '@/components/matchday/MatchdayRow'

/**
 * Everything the home page shows for an active tournament, from one viewer's point of view: their
 * unplayed games split into catch-up and upcoming, the featured matchday ("This week" / "Next up"),
 * the standings, and the overdue game the orange banner points at.
 */
export async function loadActiveDashboard(tournamentId: number, userId: number) {
  // Everything below is independent, so it goes out in one parallel batch.
  const today = todayISO()
  const homeUser = alias(users, 'home_user')
  const awayUser = alias(users, 'away_user')
  const [myPendingGames, scores, weekGames] = await Promise.all([
    db.select({
      game: games,
      homePlayer: { id: homeUser.id, name: homeUser.name, avatarColor: homeUser.avatarColor },
      awayPlayer: { id: awayUser.id, name: awayUser.name, avatarColor: awayUser.avatarColor },
      matchday: { number: matchdays.number, weekStart: matchdays.weekStart, weekEnd: matchdays.weekEnd },
    })
      .from(games)
      .leftJoin(homeUser, eq(homeUser.id, games.homePlayerId))
      .leftJoin(awayUser, eq(awayUser.id, games.awayPlayerId))
      .leftJoin(matchdays, eq(matchdays.id, games.matchdayId))
      .where(and(
        eq(games.tournamentId, tournamentId),
        or(eq(games.homePlayerId, userId), eq(games.awayPlayerId, userId)),
        inArray(games.status, [...UNPLAYED_STATUSES])
      ))
      // Explicit, so "the game to play next" below doesn't depend on whichever index SQLite uses.
      .orderBy(games.id),
    computeStandingsWithMovement(tournamentId),
    // The featured matchday's regular games, both players joined: the matchday in progress or,
    // between matchdays, the next to start — the earliest whose week hasn't ended. The subquery
    // picks it, so there's no separate "which matchday" round trip.
    db.select({
      game: games,
      md: { id: matchdays.id, number: matchdays.number, weekStart: matchdays.weekStart, weekEnd: matchdays.weekEnd },
      homeName: homeUser.name, homeColor: homeUser.avatarColor, awayName: awayUser.name, awayColor: awayUser.avatarColor,
    })
      .from(games)
      .innerJoin(matchdays, eq(matchdays.id, games.matchdayId))
      .leftJoin(homeUser, eq(homeUser.id, games.homePlayerId))
      .leftJoin(awayUser, eq(awayUser.id, games.awayPlayerId))
      .where(and(
        inArray(games.matchdayId, db.select({ id: matchdays.id }).from(matchdays)
          .where(and(eq(matchdays.tournamentId, tournamentId), gte(matchdays.weekEnd, today)))
          .orderBy(matchdays.weekStart)
          .limit(1)),
        eq(games.isCatchUp, false),
      )),
  ])

  const enrichedGames = myPendingGames.map(row => ({
    ...row.game, homePlayer: row.homePlayer, awayPlayer: row.awayPlayer, matchday: row.matchday,
    weekStart: row.matchday?.weekStart ?? null, weekEnd: row.matchday?.weekEnd ?? null,
  }))

  // The featured matchday, shown in its own card: who you play (or played, or that you rest) and how
  // far the league has got through it. Its game is left out of the lists below.
  const featured = weekGames[0]?.md ?? null
  const meEntry = scores.find(s => s.userId === userId)
  const myWeek = weekGames.find(r => r.game.homePlayerId === userId || r.game.awayPlayerId === userId)
  let mine: MyMatchday | undefined
  if (meEntry && featured) {
    if (myWeek) {
      const g = myWeek.game
      const isHome = g.homePlayerId === userId
      const p = isFinished(g.status) ? perspective(g, userId) : null
      mine = {
        resting: false,
        me: { name: meEntry.name, avatarColor: meEntry.avatarColor },
        opponent: isHome ? { name: myWeek.awayName ?? '—', avatarColor: myWeek.awayColor } : { name: myWeek.homeName ?? '—', avatarColor: myWeek.homeColor },
        result: p ? { won: p.won, mySets: p.mySets, oppSets: p.oppSets, forfeited: p.forfeited } : undefined,
      }
    } else {
      mine = { resting: true }
    }
  }
  const featuredRow: MatchdayRowData | null = featured && {
    id: featured.id, number: featured.number, weekStart: featured.weekStart, weekEnd: featured.weekEnd,
    total: weekGames.length,
    played: weekGames.filter(r => isFinished(r.game.status)).length,
    past: false, hasIssue: false, mine,
  }

  // Catch-up = explicit backlog games (a newcomer's owed games) plus any regular game whose
  // matchday has already started but is still unplayed — except the featured matchday's, which
  // has its own card.
  const catchUpGames = enrichedGames
    .filter(g => g.isCatchUp || (g.weekStart && g.weekStart <= today && g.matchdayId !== featured?.id))
    .sort((a, b) => (a.matchday?.number ?? 0) - (b.matchday?.number ?? 0))
  const upcomingGames = enrichedGames
    .filter(g => !g.isCatchUp && (!g.weekStart || g.weekStart > today) && g.matchdayId !== featured?.id)
    .sort((a, b) => (a.matchday?.number ?? 0) - (b.matchday?.number ?? 0))
    .slice(0, 4)

  // An owed game is the one thing more urgent than this week's — the page gives it the banner on top.
  const overdueGame = enrichedGames.find(g =>
    isUnplayed(g.status) &&
    (g.isCatchUp || (g.weekEnd != null && g.weekEnd < today)))
  const overdue = overdueGame ? {
    gameId: overdueGame.id,
    opponentName: overdueGame.homePlayerId === userId ? (overdueGame.awayPlayer?.name ?? '—') : (overdueGame.homePlayer?.name ?? '—'),
  } : null

  return {
    today, scores, meEntry, featured, featuredRow,
    myWeekGameId: myWeek?.game.id ?? null,
    catchUpGames, upcomingGames, overdue,
  }
}
