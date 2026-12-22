import { NextRequest, NextResponse } from 'next/server'
import { XMAS_ENABLED, xmasOff } from '@/lib/features'
// cache: private — writes only the xmas_* tables, which no cached league read includes (see lib/cache.ts).
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '@/lib/db'
import { readJson } from '@/lib/http'
import { xmasAnswers, xmasGames, xmasPlayers, xmasResults, xmasState, xmasTeams } from '@/lib/xmas/schema'
import { READY_MS, TIEBREAK_SLUG } from '@/lib/xmas/types'
import { getQuiz, memoryPool, studying } from '@/lib/xmas/quiz'
import { parsePrice, tiebreakContenders } from '@/lib/xmas/scoring'
import { getCurrentPlayer, getStateRow } from '@/lib/xmas/state'

export const dynamic = 'force-dynamic'

/** Answers are accepted this long past the countdown, to cover the poll delay on slow phones. */
const GRACE_MS = 1500

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

/**
 * A player answers the current quiz question. Their first answer is final; later ones are ignored.
 * Answer time is measured on the server, so phone clocks don't matter.
 */
export async function POST(req: NextRequest) {
  if (!XMAS_ENABLED) return xmasOff()
  const now = Date.now()
  const body = await readJson(req)
  if (body instanceof NextResponse) return body

  const player = await getCurrentPlayer()
  if (!player) return bad('Join first', 401)
  if (!player.teamId) return bad('You’re not in a team yet')

  const state = await getStateRow()
  if (state?.phase !== 'game' || !state.currentGameId) return bad('No question right now')
  if (state.hostPlayerId === player.id) return bad('You’re hosting, so you sit this round out', 403)
  const game = await db.select({ slug: xmasGames.slug }).from(xmasGames).where(eq(xmasGames.id, state.currentGameId)).get()
  const quiz = game ? getQuiz(game.slug) : null
  const index = state.questionIndex
  const q = quiz && index !== null ? quiz.questions[index] : null
  if (!quiz || !q || state.questionStage !== 'question' || !state.questionStartedAt) return bad('No question right now')
  if (body?.questionId !== q.id) return bad('That question has closed')

  const elapsedMs = now - state.questionStartedAt
  // The countdown before the question appears: nobody may answer yet.
  if (elapsedMs < 0) return bad('Not yet! Wait for the countdown')
  if (elapsedMs > quiz.seconds * 1000 + GRACE_MS) return bad('Time’s up!')
  // Everyone was in and the automatic reveal has started: no latecomers (they'd see the answer).
  if (state.revealAt !== null) return bad('Answers are closed, the reveal is coming!')

  let contenders: number[] | null = null
  if (game!.slug === TIEBREAK_SLUG) {
    const [teams, results] = await Promise.all([
      db.select({ id: xmasTeams.id }).from(xmasTeams),
      db.select().from(xmasResults),
    ])
    contenders = tiebreakContenders(teams.map(t => t.id), results, state.currentGameId)
    if (!contenders.includes(player.teamId)) return bad('Only the tied teams play the tie-breaker. Enjoy the show! 🍿', 403)
  }

  let answer: string
  if (quiz.kind === 'choice') {
    const choice = body?.answer
    if (!Number.isInteger(choice) || choice < 0 || choice >= quiz.questions[index!].options.length) return bad('Pick an option')
    answer = String(choice)
  } else if (quiz.kind === 'memory') {
    if (studying(quiz, state.questionStartedAt, now)) return bad('Still memorising, look at the TV!')
    const size = memoryPool(quiz.questions[index!]).pool.length
    const picks = body?.answer
    if (!Array.isArray(picks) || !picks.every(p => Number.isInteger(p) && p >= 0 && p < size)) return bad('Pick items from the grid')
    if (!picks.length) return bad('Pick at least one item')
    answer = JSON.stringify([...new Set<number>(picks)].sort((a, b) => a - b))
  } else {
    const price = parsePrice(String(body?.answer ?? ''))
    if (price === null) return bad('Enter a price, e.g. 12.50')
    answer = String(price)
  }

  await db.insert(xmasAnswers)
    .values({ questionId: q.id, playerId: player.id, teamId: player.teamId, answer, elapsedMs: Math.max(0, elapsedMs) })
    .onConflictDoNothing()

  await revealIfEveryoneAnswered(q.id, index!, state.hostPlayerId ?? null, contenders)
  return NextResponse.json({ ok: true })
}

/**
 * Once every expected player has answered (everyone in a team except the host; only the tied
 * teams in the tie-breaker), schedule the reveal a countdown from now, saving the rest of the
 * countdown. Guarded on the same question still being open and no reveal scheduled yet, so two
 * last answers landing together just schedule it once.
 */
async function revealIfEveryoneAnswered(questionId: string, index: number, hostPlayerId: number | null, contenders: number[] | null) {
  const [players, answered] = await Promise.all([
    db.select({ id: xmasPlayers.id, teamId: xmasPlayers.teamId }).from(xmasPlayers),
    db.select({ playerId: xmasAnswers.playerId }).from(xmasAnswers).where(eq(xmasAnswers.questionId, questionId)),
  ])
  const expected = players.filter(p =>
    p.teamId !== null && p.id !== hostPlayerId && (!contenders || contenders.includes(p.teamId)))
  const done = new Set(answered.map(a => a.playerId))
  if (!expected.length || !expected.every(p => done.has(p.id))) return

  await db.update(xmasState)
    .set({ revealAt: Date.now() + READY_MS })
    .where(and(
      eq(xmasState.id, 1),
      isNull(xmasState.revealAt),
      eq(xmasState.questionStage, 'question'),
      eq(xmasState.questionIndex, index),
    ))
}
