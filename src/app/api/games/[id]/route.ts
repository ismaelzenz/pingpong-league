import { NextRequest, NextResponse, after } from 'next/server'
import { db } from '@/lib/db'
import { games, matchdays, tournaments } from '@/lib/db/schema'
import { requireUser, requireAdmin } from '@/lib/auth/api'
import { sendPush } from '@/lib/services/push'
import { isValidResult } from '@/lib/domain/gameResult'
import { winnersOf } from '@/lib/domain/elo'
import { syncEloForGame } from '@/lib/services/eloLedger'
import { afterLeagueChange } from '@/lib/cache'
import { todayISO } from '@/lib/dates'
import { and, eq, inArray } from 'drizzle-orm'
import { UNPLAYED_STATUSES, isFinished, isUnplayed } from '@/lib/domain/gameStatus'
import { readJson } from '@/lib/http'
import { checkLineup } from '@/lib/services/lineup'

// A matchday an admin may still restructure: it hasn't started yet.
async function getEditableMatchday(matchdayId: number) {
  const md = await db.select({ id: matchdays.id, weekStart: matchdays.weekStart }).from(matchdays).where(eq(matchdays.id, matchdayId)).then(r => r[0])
  const today = todayISO()
  const isFuture = !!md?.weekStart && md.weekStart > today
  return { md, isFuture }
}

type Game = typeof games.$inferSelect
type UserSession = Exclude<Awaited<ReturnType<typeof requireUser>>, NextResponse>

/** What every PATCH action gets: who's asking, the game as it stands, and the request body. */
interface ActionContext {
  session: UserSession
  game: Game
  gameId: number
  isParticipant: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the parsed JSON body; each action validates the fields it uses
  body: any
}

/** The success response shared by every action that wrote to the game. */
function written() {
  afterLeagueChange()
  return NextResponse.json({ ok: true })
}

const winnersFor = (game: Game, homeSets: number, awaySets: number) =>
  winnersOf({ homePlayerIds: [game.homePlayerId], awayPlayerIds: [game.awayPlayerId], homeSets, awaySets })

async function enterResult({ session, game, gameId, isParticipant, body }: ActionContext) {
  const { homeSets, awaySets } = body
  // A postponed game can be scored directly once it's played (no need to un-postpone first).
  if (game.status !== 'pending' && game.status !== 'postponed') {
    return NextResponse.json({ error: 'Result already entered or game finished' }, { status: 400 })
  }
  if (!isParticipant) return NextResponse.json({ error: 'Only the players can enter a result' }, { status: 403 })
  if (!isValidResult(homeSets, awaySets)) return NextResponse.json({ error: 'Invalid result' }, { status: 400 })

  // A future matchday is no longer a barrier. People play ahead — someone's away next week, or
  // two players are both free today — and refusing the result just meant it got entered late or
  // not at all. The matchday still says when the game was *scheduled*; `submittedAt` records
  // when it was actually played.

  // Auto-approved: whichever player was quicker to the phone settles it. `submittedAt` doubles as
  // when the game was played — it's the moment a player stood there and typed the score in — and
  // it's what orders the ELO ledger, so it's set once here and never moved by a later correction.
  const now = new Date().toISOString()
  // Only while it's still unplayed, checked in the same statement: if both players enter the
  // score at the same moment, the second update matches nothing and is told so, instead of
  // silently overwriting the first and sending a second round of pushes.
  const updated = await db.update(games).set({
    homeSets,
    awaySets,
    status: 'confirmed',
    submittedBy: session.userId,
    submittedAt: now,
    // No confirmedBy: nobody confirmed it, the system approved it on entry.
    confirmedAt: now,
    updatedAt: now,
  }).where(and(eq(games.id, gameId), inArray(games.status, [...UNPLAYED_STATUSES])))
    .returning({ id: games.id })
  if (updated.length === 0) {
    return NextResponse.json({ error: 'The result was already entered — refresh to see it' }, { status: 409 })
  }

  await syncEloForGame('league', gameId, winnersFor(game, homeSets, awaySets))

  // Tell the opponent it's on the board — and that they can correct it if it's wrong.
  const opponentId = game.homePlayerId === session.userId ? game.awayPlayerId : game.homePlayerId
  after(() => sendPush(opponentId, {
    title: 'Result recorded',
    body: `${session.name} entered ${homeSets}–${awaySets}. Tap to check it — you can report it if it's wrong.`,
    url: `/games/${gameId}`,
  }, 'resultRecorded'))

  return written()
}

async function reportResult({ session, game, gameId, isParticipant, body }: ActionContext) {
  const { homeSets, awaySets } = body
  // "Report a wrong result": either player can overwrite a recorded score with the right one.
  // No approval step here either — the correction stands the moment it's submitted.
  if (game.status !== 'confirmed') return NextResponse.json({ error: 'No recorded result to correct' }, { status: 400 })
  if (!isParticipant) return NextResponse.json({ error: 'Only the players can correct a result' }, { status: 403 })
  if (!isValidResult(homeSets, awaySets)) return NextResponse.json({ error: 'Invalid result' }, { status: 400 })
  if (homeSets === game.homeSets && awaySets === game.awaySets) {
    return NextResponse.json({ error: 'That is already the recorded result' }, { status: 400 })
  }

  const now = new Date().toISOString()
  await db.update(games).set({
    homeSets,
    awaySets,
    correctedBy: session.userId,
    correctedAt: now,
    updatedAt: now,
    // submittedAt is deliberately untouched: the game was still played when it was played.
  }).where(eq(games.id, gameId))

  // Ratings only ever depended on who won, so a 2–0 → 2–1 fix reshuffles the league table and
  // leaves every rating alone; a flipped winner replays the ledger from that game onward.
  const eloChanged = await syncEloForGame('league', gameId, winnersFor(game, homeSets, awaySets))
  afterLeagueChange()

  const otherId = game.homePlayerId === session.userId ? game.awayPlayerId : game.homePlayerId
  after(() => sendPush(otherId, {
    title: 'Result corrected',
    body: `${session.name} changed the score to ${homeSets}–${awaySets}.`,
    url: `/games/${gameId}`,
  }, 'resultCorrected'))

  return NextResponse.json({ ok: true, eloChanged })
}

async function togglePostpone({ session, game, gameId }: ActionContext) {
  if (!isUnplayed(game.status)) return NextResponse.json({ error: 'Cannot postpone' }, { status: 400 })

  const becomingPostponed = game.status !== 'postponed'
  await db.update(games).set({
    status: becomingPostponed ? 'postponed' : 'pending',
    updatedAt: new Date().toISOString(),
  }).where(eq(games.id, gameId))

  // Notify the other player(s) when a game is postponed (not when it's un-postponed).
  // If an admin who isn't in the game postpones it, both players are notified.
  if (becomingPostponed) {
    const recipients = [game.homePlayerId, game.awayPlayerId].filter(id => id !== session.userId)
    after(() => Promise.all(recipients.map(id => sendPush(id, {
      title: 'Game postponed',
      body: `${session.name} postponed your game — it'll still need to be played.`,
      url: `/games/${gameId}`,
    }, 'gamePostponed'))))
  }

  return written()
}

async function editPlayers({ session, game, gameId, body }: ActionContext) {
  // Admin fixes the line-up of a not-yet-started matchday.
  if (!session.isAdmin) return NextResponse.json({ error: 'Admin only' }, { status: 403 })
  if (isFinished(game.status)) {
    return NextResponse.json({ error: 'Cannot edit a game that already has a result' }, { status: 400 })
  }
  const { isFuture } = await getEditableMatchday(game.matchdayId)
  if (!isFuture) return NextResponse.json({ error: 'Can only edit future matchdays' }, { status: 400 })

  const lineup = await checkLineup(game.tournamentId, body)
  if (lineup instanceof NextResponse) return lineup

  await db.update(games).set({
    homePlayerId: lineup.homePlayerId,
    awayPlayerId: lineup.awayPlayerId,
    updatedAt: new Date().toISOString(),
  }).where(eq(games.id, gameId))

  return written()
}

async function adminSetResult({ session, game, gameId, body }: ActionContext) {
  const { homeSets, awaySets } = body
  // Admin correction of a result (works even on already-confirmed/forfeited games).
  if (!session.isAdmin) return NextResponse.json({ error: 'Admin only' }, { status: 403 })
  if (!isValidResult(homeSets, awaySets)) return NextResponse.json({ error: 'Invalid result' }, { status: 400 })

  const now = new Date().toISOString()
  await db.update(games).set({
    homeSets,
    awaySets,
    status: 'confirmed',
    confirmedBy: session.userId,
    confirmedAt: now,
    // A game the admin scores from scratch has no entry timestamp yet — give it one, since
    // that's what places it in the ELO ledger's chronology.
    submittedAt: game.submittedAt ?? now,
    updatedAt: now,
  }).where(eq(games.id, gameId))

  await syncEloForGame('league', gameId, winnersFor(game, homeSets, awaySets))

  return written()
}

async function forfeit({ session, game, gameId }: ActionContext) {
  if (!session.isAdmin) return NextResponse.json({ error: 'Admin only' }, { status: 403 })
  if (isFinished(game.status)) {
    return NextResponse.json({ error: 'Cannot forfeit a completed game' }, { status: 400 })
  }
  await db.update(games).set({
    status: 'forfeited',
    homeSets: 0,
    awaySets: 0,
    updatedAt: new Date().toISOString(),
  }).where(eq(games.id, gameId))

  // A forfeit has no winner, so it drops out of ELO entirely — if the game had been rated
  // before, this pulls it back out and replays what came after.
  await syncEloForGame('league', gameId, null)

  return written()
}

/** What players do to their own games. Once a season is finished these stop; admins' fixes don't. */
const PLAYER_ACTIONS = new Set(['enter', 'report', 'postpone'])

const ACTIONS: Record<string, (ctx: ActionContext) => Promise<NextResponse>> = {
  'enter': enterResult,
  'report': reportResult,
  'postpone': togglePostpone,
  'edit-players': editPlayers,
  'admin-set-result': adminSetResult,
  'forfeit': forfeit,
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireUser()
  if (session instanceof NextResponse) return session

  const { id } = await params
  const gameId = parseInt(id)
  const json = await readJson(req)
  if (json instanceof NextResponse) return json
  const body = json

  const game = await db.select().from(games).where(eq(games.id, gameId)).get()
  if (!game) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const isParticipant = session.userId === game.homePlayerId || session.userId === game.awayPlayerId
  if (!isParticipant && !session.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const handler = Object.hasOwn(ACTIONS, body.action) ? ACTIONS[body.action] : undefined
  if (!handler) return NextResponse.json({ error: 'Unknown action' }, { status: 400 })

  // A finished season is the historical record: its recap and awards are built from these
  // results, so players can't change them any more. An admin can still correct or forfeit a game.
  if (PLAYER_ACTIONS.has(body.action)) {
    const tournament = await db.select({ status: tournaments.status }).from(tournaments)
      .where(eq(tournaments.id, game.tournamentId)).then(r => r[0])
    if (tournament?.status === 'finished') {
      return NextResponse.json({ error: 'This season has finished, so its results are final' }, { status: 400 })
    }
  }
  return handler({ session, game, gameId, isParticipant, body })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await params
  const gameId = parseInt(id)
  const game = await db.select().from(games).where(eq(games.id, gameId)).get()
  if (!game) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  if (isFinished(game.status)) {
    return NextResponse.json({ error: 'Cannot remove a game that already has a result' }, { status: 400 })
  }
  const { isFuture } = await getEditableMatchday(game.matchdayId)
  if (!isFuture) return NextResponse.json({ error: 'Can only edit future matchdays' }, { status: 400 })

  await db.delete(games).where(eq(games.id, gameId))
  afterLeagueChange()
  return NextResponse.json({ ok: true })
}
