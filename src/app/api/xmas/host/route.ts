import { NextRequest, NextResponse } from 'next/server'
import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/lib/db'
import { requireAdmin } from '@/lib/auth/api'
import { readJson } from '@/lib/http'
import { xmasAnswers, xmasGames, xmasPlayers, xmasResults, xmasState, xmasTeams, xmasTimes } from '@/lib/xmas/schema'
import { GAME_INFO } from '@/lib/xmas/gameInfo'
import { eligibleCounts, getQuiz, loadAnswers, questionIds, revealedCount, roundTotals } from '@/lib/xmas/quiz'
import { placesFromTotals, tiebreakContenders, topTied } from '@/lib/xmas/scoring'
import { getStateRow, isEventHost, PLAYER_COOKIE, PLAYER_COOKIE_OPTS } from '@/lib/xmas/state'
import { FREEZE_MS, NAME_MAX, PHASES, READY_MS, TEAM_COLORS, TIEBREAK_SLUG, pointsForPlace, type Phase } from '@/lib/xmas/types'

export const dynamic = 'force-dynamic'

const bad = (error: string) => NextResponse.json({ error }, { status: 400 })
const cleanName = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '')
const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0

/** Every host control goes through here as `{ action, ...args }`. Pong admins only. */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin()
  if (auth instanceof NextResponse) return auth

  const body = await readJson(req)
  if (body instanceof NextResponse) return body

  // One host at a time. Any admin may take over explicitly (e.g. the host's laptop dies); every
  // other action needs the claim, so a second admin playing on their phone can't drive the game.
  if (body?.action === 'claimHost') {
    await setQuestion({ hostUserId: auth.userId })
    return NextResponse.json({ ok: true })
  }
  if (!isEventHost(auth, await getStateRow())) {
    return NextResponse.json({ error: 'Someone else is hosting. Open the host panel to take over.' }, { status: 403 })
  }

  switch (body?.action) {
    case 'createTeam': {
      const name = cleanName(body.name)
      if (!name || name.length > NAME_MAX) return bad('Team name must be 1–24 characters')
      const count = (await db.select({ id: xmasTeams.id }).from(xmasTeams)).length
      await db.insert(xmasTeams).values({ name, color: TEAM_COLORS[count % TEAM_COLORS.length] })
      break
    }

    case 'renameTeam': {
      const name = cleanName(body.name)
      if (!isId(body.teamId)) return bad('teamId required')
      if (!name || name.length > NAME_MAX) return bad('Team name must be 1–24 characters')
      await db.update(xmasTeams).set({ name }).where(eq(xmasTeams.id, body.teamId))
      break
    }

    case 'deleteTeam': {
      if (!isId(body.teamId)) return bad('teamId required')
      await db.update(xmasPlayers).set({ teamId: null }).where(eq(xmasPlayers.teamId, body.teamId))
      await db.delete(xmasResults).where(eq(xmasResults.teamId, body.teamId))
      await db.delete(xmasTimes).where(eq(xmasTimes.teamId, body.teamId))
      await db.delete(xmasAnswers).where(eq(xmasAnswers.teamId, body.teamId))
      await db.delete(xmasTeams).where(eq(xmasTeams.id, body.teamId))
      break
    }

    case 'assignPlayer': {
      if (!isId(body.playerId)) return bad('playerId required')
      const teamId = body.teamId === null ? null : body.teamId
      if (teamId !== null && !isId(teamId)) return bad('teamId must be a team or null')
      await db.update(xmasPlayers).set({ teamId }).where(eq(xmasPlayers.id, body.playerId))
      break
    }

    case 'addPlayer': {
      // For someone without a phone. They get a token nobody holds; they can still claim the
      // name later by joining with it.
      const name = cleanName(body.name)
      if (!name || name.length > NAME_MAX) return bad('Name must be 1–24 characters')
      await db.insert(xmasPlayers).values({ name, token: crypto.randomUUID() })
      break
    }

    case 'removePlayer': {
      if (!isId(body.playerId)) return bad('playerId required')
      await db.delete(xmasPlayers).where(eq(xmasPlayers.id, body.playerId))
      const st = await getStateRow()
      if (st?.hostPlayerId === body.playerId) await setQuestion({ hostPlayerId: null })
      break
    }

    case 'setHostPlayer': {
      // "I'm playing as …": that player sits out the app games. Also signs this browser in as
      // them, so the host's own Play tab is their player view.
      if (body.playerId === null) {
        await setQuestion({ hostPlayerId: null })
        break
      }
      if (!isId(body.playerId)) return bad('playerId must be a player or null')
      const player = await db.select().from(xmasPlayers).where(eq(xmasPlayers.id, body.playerId)).get()
      if (!player) return bad('Unknown player')
      await setQuestion({ hostPlayerId: player.id })
      const res = NextResponse.json({ ok: true })
      res.cookies.set(PLAYER_COOKIE, player.token, PLAYER_COOKIE_OPTS)
      return res
    }

    case 'setMusicPaused': {
      if (typeof body.paused !== 'boolean') return bad('paused must be true or false')
      await db.update(xmasState).set({ musicPaused: body.paused }).where(eq(xmasState.id, 1))
      break
    }

    case 'timerStart': {
      // A physical game's countdown starts after a 5-second countdown: for one team (teamId) or everyone (null).
      // Also how Restart works: the same again, from a fresh countdown.
      let teamId: number | null = null
      if (body.teamId !== null && body.teamId !== undefined) {
        if (!isId(body.teamId)) return bad('teamId must be a team or null')
        const team = await db.select().from(xmasTeams).where(eq(xmasTeams.id, body.teamId)).get()
        if (!team) return bad('Unknown team')
        teamId = team.id
      }
      await setQuestion({ ...NO_TIMER, timerTeamId: teamId, timerStartedAt: Date.now() + READY_MS })
      break
    }

    case 'timerPause': {
      const st = await getStateRow()
      if (!st?.timerStartedAt || st.timerPausedAt) return bad('The clock isn’t running')
      await setQuestion({ timerPausedAt: Date.now() })
      break
    }

    case 'timerResume': {
      const st = await getStateRow()
      if (!st?.timerStartedAt || !st.timerPausedAt) return bad('The clock isn’t paused')
      // Shift everything forward by the pause, so the clock carries on where it stopped.
      const shift = Date.now() - st.timerPausedAt
      await setQuestion({
        timerStartedAt: st.timerStartedAt + shift,
        timerFreezeUntil: st.timerFreezeUntil === null ? null : st.timerFreezeUntil + shift,
        timerFreezeFrom: st.timerFreezeFrom === null ? null : st.timerFreezeFrom + shift,
        timerPausedAt: null,
      })
      break
    }

    case 'timerFreeze': {
      // Penalty: the team stops for FREEZE_MS while the clock keeps running. The freeze starts on
      // the clock's next whole second at least FREEZE_LEAD_MS away: every screen has it by then
      // (they poll), so the 7 gets its full second, and its numbers tick with the clock's.
      // Pressed again during a freeze, it adds FREEZE_MS more on the end.
      const st = await getStateRow()
      const now = Date.now()
      if (!st?.timerStartedAt || st.timerPausedAt || now < st.timerStartedAt) return bad('Start the clock first')
      if (st.timerFreezeUntil && st.timerFreezeUntil > now) {
        await setQuestion({ timerFreezeUntil: st.timerFreezeUntil + FREEZE_MS })
        break
      }
      const from = st.timerStartedAt + Math.ceil((now + FREEZE_LEAD_MS - st.timerStartedAt) / 1000) * 1000
      await setQuestion({ timerFreezeFrom: from, timerFreezeUntil: from + FREEZE_MS })
      break
    }

    case 'timerStop': {
      // Per-team games: Stop means the team finished, so their time is saved and shown on the
      // game's overview (capped at the game's length; nothing saved during the countdown).
      const st = await getStateRow()
      if (st?.timerTeamId && st.timerStartedAt && st.currentGameId) {
        const game = await db.select({ slug: xmasGames.slug }).from(xmasGames).where(eq(xmasGames.id, st.currentGameId)).get()
        const config = game ? GAME_INFO[game.slug]?.timer : undefined
        const elapsed = (st.timerPausedAt ?? Date.now()) - st.timerStartedAt
        if (config?.perTeam && elapsed > 0) {
          const ms = Math.min(elapsed, config.seconds * 1000)
          await db.insert(xmasTimes).values({ gameId: st.currentGameId, teamId: st.timerTeamId, ms })
            .onConflictDoUpdate({ target: [xmasTimes.gameId, xmasTimes.teamId], set: { ms } })
        }
      }
      await setQuestion(NO_TIMER)
      break
    }

    case 'clearTime': {
      if (!isId(body.gameId) || !isId(body.teamId)) return bad('gameId and teamId required')
      await db.delete(xmasTimes).where(and(eq(xmasTimes.gameId, body.gameId), eq(xmasTimes.teamId, body.teamId)))
      break
    }

    case 'setPhase': {
      const phase = body.phase as Phase
      if (!PHASES.includes(phase)) return bad('Unknown phase')
      let gameId: number | null = null
      if (phase === 'game') {
        if (!isId(body.gameId)) return bad('gameId required for the game phase')
        gameId = body.gameId
      } else if (phase === 'leaderboard' && isId(body.gameId)) {
        // The slideshow's "leaderboard after game N", so Next/Back know where they are.
        gameId = body.gameId
      }
      const prev = await getStateRow()
      // Coming back to the game the quiz progress belongs to (e.g. Back from its leaderboard)
      // keeps it where it was; switching to another game starts that one from its intro.
      const sameGame = phase !== 'game' || prev?.currentGameId === gameId
      await db.update(xmasState)
        .set({
          phase,
          currentGameId: gameId,
          updatedAt: new Date().toISOString(),
          ...(sameGame ? {} : NO_QUESTION),
          // A game's countdown belongs to the screen it was started on.
          ...NO_TIMER,
        })
        .where(eq(xmasState.id, 1))
      break
    }

    case 'quizNext': {
      const cur = await currentQuiz()
      if (cur instanceof NextResponse) return cur
      const next = cur.state.questionIndex === null ? 0 : cur.state.questionIndex + 1
      if (next >= cur.quiz.questions.length) {
        const err = await finishRound(cur)
        if (err) return bad(err)
      } else {
        // Opening a question always starts it clean. Without this, a round played before (the
        // rehearsal, a test) leaves its answers behind and teams show as locked in instantly.
        await db.delete(xmasAnswers).where(eq(xmasAnswers.questionId, cur.quiz.questions[next].id))
        // Opens READY_MS from now: every screen counts down and reveals it at the same moment,
        // whichever second its last poll landed in.
        await setQuestion({ questionIndex: next, questionStage: 'question', questionStartedAt: Date.now() + READY_MS, revealAt: null })
      }
      break
    }

    case 'quizReveal': {
      const cur = await currentQuiz()
      if (cur instanceof NextResponse) return cur
      if (cur.state.questionIndex === null || cur.state.questionStage !== 'question') return bad('No open question to reveal')
      // Pressing Reveal during an automatic countdown just reveals now.
      await setQuestion({ questionStage: 'reveal', revealAt: null })
      break
    }

    case 'quizSummary': {
      const cur = await currentQuiz()
      if (cur instanceof NextResponse) return cur
      const err = await finishRound(cur)
      if (err) return bad(err)
      break
    }

    case 'quizClear': {
      // Wipe a round's answers and placement so it can be played again (e.g. after the rehearsal).
      if (!isId(body.gameId)) return bad('gameId required')
      const game = await db.select().from(xmasGames).where(eq(xmasGames.id, body.gameId)).get()
      const quiz = game ? getQuiz(game.slug) : null
      if (!quiz) return bad('Not a quiz game')
      const ids = questionIds(quiz)
      if (ids.length) await db.delete(xmasAnswers).where(inArray(xmasAnswers.questionId, ids))
      await db.delete(xmasResults).where(eq(xmasResults.gameId, body.gameId))
      const st = await getStateRow()
      if (st?.currentGameId === body.gameId) await setQuestion(NO_QUESTION)
      break
    }

    case 'setResults': {
      // `places` maps teamId → finishing place (1 = winner). Teams left out get no result.
      // Replaces whatever was entered before for this game.
      if (!isId(body.gameId)) return bad('gameId required')
      const places = body.places as Record<string, unknown>
      if (!places || typeof places !== 'object') return bad('places required')
      const rows: { gameId: number; teamId: number; place: number; points: number }[] = []
      for (const [teamId, place] of Object.entries(places)) {
        if (place === null || place === '') continue
        if (!isId(Number(teamId)) || !isId(place)) return bad('Places must be whole numbers from 1')
        rows.push({ gameId: body.gameId, teamId: Number(teamId), place, points: pointsForPlace(place) })
      }
      const game = await db.select({ id: xmasGames.id }).from(xmasGames).where(eq(xmasGames.id, body.gameId)).get()
      if (!game) return bad('Unknown game')
      if (rows.length) {
        const known = await db.select({ id: xmasTeams.id }).from(xmasTeams)
          .where(inArray(xmasTeams.id, rows.map(r => r.teamId)))
        if (known.length !== rows.length) return bad('Unknown team')
      }
      await db.delete(xmasResults).where(eq(xmasResults.gameId, body.gameId))
      if (rows.length) await db.insert(xmasResults).values(rows)
      break
    }

    case 'reset': {
      // Start the day over: players, teams and scores gone; the games list stays.
      await db.delete(xmasResults)
      await db.delete(xmasTimes)
      await db.delete(xmasAnswers)
      await db.delete(xmasPlayers)
      await db.delete(xmasTeams)
      // Local testing only: put the mock players straight back, so there's always a room to play
      // with. Never in production — a reset there must leave no fake players at the real event.
      if (process.env.NODE_ENV !== 'production') {
        await db.insert(xmasPlayers).values(MOCK_PLAYERS.map(name => ({ name, token: crypto.randomUUID() })))
      }
      await db.update(xmasState)
        .set({ phase: 'lobby', currentGameId: null, hostPlayerId: null, updatedAt: new Date().toISOString(), ...NO_QUESTION, ...NO_TIMER })
        .where(eq(xmasState.id, 1))
      break
    }

    default:
      return bad('Unknown action')
  }

  return NextResponse.json({ ok: true })
}

/** Re-added by Reset in local dev. Join with one of these names in a private window to play as them. */
const MOCK_PLAYERS = ['Rudolph', 'Dasher', 'Dancer', 'Prancer', 'Vixen', 'Comet', 'Cupid', 'Donner', 'Blitzen', 'Frosty']

const NO_QUESTION = { questionIndex: null, questionStage: null, questionStartedAt: null, revealAt: null }
const NO_TIMER = { timerTeamId: null, timerStartedAt: null, timerPausedAt: null, timerFreezeUntil: null, timerFreezeFrom: null }
/** A freeze starts at least this long after the press, so every screen has it before it begins. */
const FREEZE_LEAD_MS = 1000

async function setQuestion(fields: Partial<typeof xmasState.$inferInsert>) {
  await db.update(xmasState).set({ ...fields, updatedAt: new Date().toISOString() }).where(eq(xmasState.id, 1))
}

type CurrentQuiz = {
  state: NonNullable<Awaited<ReturnType<typeof getStateRow>>>
  gameId: number
  quiz: NonNullable<ReturnType<typeof getQuiz>>
}

/** The quiz game on the TV right now, or the 400 to return when there isn't one. */
async function currentQuiz(): Promise<CurrentQuiz | NextResponse> {
  const state = await getStateRow()
  if (state?.phase !== 'game' || !state.currentGameId) return bad('Put a quiz game on the TV first')
  const game = await db.select().from(xmasGames).where(eq(xmasGames.id, state.currentGameId)).get()
  const quiz = game ? getQuiz(game.slug) : null
  if (!quiz) return bad('The game on the TV isn’t a quiz')
  if (!quiz.questions.length) return bad('This quiz has no questions yet')
  return { state, gameId: state.currentGameId, quiz }
}

/**
 * End the round: show the summary and turn round totals into the game's placements on the main
 * leaderboard (5 / 3 / 1). Overwrites any placement entered by hand; the host can still edit it.
 * Nothing is saved if nobody scored, so an empty round doesn't hand every team first place.
 */
async function finishRound({ state, gameId, quiz }: CurrentQuiz): Promise<string | null> {
  const shown = state.questionIndex ?? -1
  const teams = await db.select({ id: xmasTeams.id }).from(xmasTeams)
  const players = await db.select({ id: xmasPlayers.id, teamId: xmasPlayers.teamId }).from(xmasPlayers)
  const answers = await loadAnswers(quiz)
  const eligible = eligibleCounts(players, state.hostPlayerId ?? null)
  const count = revealedCount(shown < 0 ? null : shown, 'summary')

  const game = await db.select({ slug: xmasGames.slug }).from(xmasGames).where(eq(xmasGames.id, gameId)).get()
  if (game?.slug === TIEBREAK_SLUG) return finishTiebreak(gameId, quiz, answers, eligible, count, teams.map(t => t.id), shown)

  // Only teams that scored are placed: a team on 0 round points gets 0 on the leaderboard (no
  // result row, shown as "–" in the host panel), and doesn't take a place from anyone.
  const scored = roundTotals(quiz, answers, count, teams.map(t => t.id), eligible).filter(t => t.points > 0)
  await db.delete(xmasResults).where(eq(xmasResults.gameId, gameId))
  if (scored.length) {
    const places = placesFromTotals(scored)
    await db.insert(xmasResults).values(scored.map(t => {
      const place = places.get(t.teamId)!
      return { gameId, teamId: t.teamId, place, points: pointsForPlace(place) }
    }))
  }
  // Straight on to this game's leaderboard (with each team's +points), as after a physical game:
  // no separate round-results screen. Saved first, so the TV never shows it without the points.
  await setQuestion({ questionIndex: Math.max(0, shown), questionStage: 'summary', phase: 'leaderboard', currentGameId: gameId })
  return null
}

/**
 * Tie-breaker: only the tied teams are ranked. A clear leader wins +1 on the leaderboard (which
 * breaks the tie); the others get 0. Still level means it isn't over: the host plays another
 * question, so nothing is saved and the TV stays on the question.
 */
async function finishTiebreak(
  gameId: number,
  quiz: CurrentQuiz['quiz'],
  answers: Awaited<ReturnType<typeof loadAnswers>>,
  eligible: Map<number, number>,
  count: number,
  teamIds: number[],
  shown: number,
): Promise<string | null> {
  const results = (await db.select().from(xmasResults)).filter(r => r.gameId !== gameId)
  const contenders = tiebreakContenders(teamIds, results, gameId)
  if (contenders.length < 2) return 'No tie at the top, so there’s nothing to break'

  const contEligible = new Map([...eligible].filter(([t]) => contenders.includes(t)))
  const totals = roundTotals(quiz, answers, count, contenders, contEligible)
  if (topTied(totals).length || !totals.some(t => t.points > 0)) {
    return count >= quiz.questions.length
      ? 'Still level and out of tie-breaker questions. Add more in content.ts, or settle it in the room and enter it by hand.'
      : 'Still level! Play the next question.'
  }

  const best = Math.max(...totals.map(t => t.points))
  await setQuestion({ questionIndex: Math.max(0, shown), questionStage: 'summary' })
  await db.delete(xmasResults).where(eq(xmasResults.gameId, gameId))
  await db.insert(xmasResults).values(totals.map(t => (
    t.points === best
      ? { gameId, teamId: t.teamId, place: 1, points: 1 }
      : { gameId, teamId: t.teamId, place: 2, points: 0 }
  )))
  return null
}
