import { cookies } from 'next/headers'
import { asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { xmasGames, xmasPlayers, xmasResults, xmasState, xmasTeams, xmasTimes } from './schema'
import { getSession } from '@/lib/auth/session'
import { correctAnswer, eligibleCounts, getQuiz, loadAnswers, memoryPool, revealedCount, roundTotals, scoreQuestion, studying } from './quiz'
import { tiebreakContenders } from './scoring'
import { PHASES, TIEBREAK_SLUG, type Phase, type QuizStage, type XmasPlayer, type XmasQuiz, type XmasState } from './types'

export const PLAYER_COOKIE = 'xmas_player'

export const PLAYER_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 14,
}

/** The player whose token is in this request's cookie, or null. */
export async function getCurrentPlayer(): Promise<(XmasPlayer & { token: string }) | null> {
  const token = (await cookies()).get(PLAYER_COOKIE)?.value
  if (!token) return null
  const row = await db.select().from(xmasPlayers).where(eq(xmasPlayers.token, token)).get()
  return row ? { id: row.id, name: row.name, teamId: row.teamId, token: row.token } : null
}

export async function getStateRow() {
  return db.select().from(xmasState).where(eq(xmasState.id, 1)).get()
}

/** Whether this session is THE host: a pong admin who holds the event's host claim. */
export function isEventHost(
  session: { userId?: number; isAdmin?: boolean },
  state: { hostUserId: number | null } | undefined,
): boolean {
  return !!session.isAdmin && !!session.userId && state?.hostUserId === session.userId
}

/** Everything the phones, the TV and the host panel render from. Polled every couple of seconds. */
export async function getXmasState(): Promise<XmasState> {
  const [state, players, teams, games, results, times, me, session] = await Promise.all([
    getStateRow(),
    db.select({ id: xmasPlayers.id, name: xmasPlayers.name, teamId: xmasPlayers.teamId })
      .from(xmasPlayers).orderBy(asc(xmasPlayers.joinedAt), asc(xmasPlayers.id)),
    db.select().from(xmasTeams).orderBy(asc(xmasTeams.id)),
    db.select().from(xmasGames).orderBy(asc(xmasGames.sort)),
    db.select().from(xmasResults),
    db.select().from(xmasTimes),
    getCurrentPlayer(),
    getSession(),
  ])
  const hostPlayerId = state?.hostPlayerId ?? null

  const totals = new Map<number, number>()
  for (const r of results) totals.set(r.teamId, (totals.get(r.teamId) ?? 0) + r.points)

  const phase = PHASES.includes(state?.phase as Phase) ? (state!.phase as Phase) : 'lobby'
  const currentGame = phase === 'game' ? games.find(g => g.id === state?.currentGameId) : undefined

  const tbGame = games.find(g => g.slug === TIEBREAK_SLUG)
  const contenders = tbGame ? tiebreakContenders(teams.map(t => t.id), results, tbGame.id) : []

  let quiz: XmasQuiz | null = null
  if (currentGame && state) {
    quiz = await buildQuiz(
      currentGame.id, currentGame.slug, state, players, teams.map(t => t.id), me?.id ?? null,
      currentGame.slug === TIEBREAK_SLUG ? contenders : null,
    )
  }

  return {
    phase,
    currentGameId: state?.currentGameId ?? null,
    quiz,
    players,
    teams: teams
      .map(t => ({ id: t.id, name: t.name, color: t.color, points: totals.get(t.id) ?? 0 }))
      .sort((a, b) => b.points - a.points || a.id - b.id),
    // The tie-breaker isn't one of "the games": it's not numbered, slid through or placed by hand.
    games: games.filter(g => g.slug !== TIEBREAK_SLUG).map(g => ({
      id: g.id,
      slug: g.slug,
      name: g.name,
      emoji: g.emoji,
      kind: g.kind,
      results: results
        .filter(r => r.gameId === g.id)
        .map(r => ({ teamId: r.teamId, place: r.place, points: r.points })),
      times: times.filter(t => t.gameId === g.id).map(t => ({ teamId: t.teamId, ms: t.ms })),
    })),
    me: me ? { id: me.id, name: me.name, teamId: me.teamId } : null,
    hostPlayerId: players.some(p => p.id === hostPlayerId) ? hostPlayerId : null,
    viewerIsHost: isEventHost(session, state),
    musicPaused: state?.musicPaused ?? false,
    // A clock is on once started; a team clock whose team was deleted is dropped.
    timer: state?.timerStartedAt && (state.timerTeamId === null || teams.some(t => t.id === state.timerTeamId))
      ? {
          teamId: state.timerTeamId,
          startedAt: state.timerStartedAt ?? null,
          pausedAt: state.timerPausedAt ?? null,
          freezeFrom: state.timerFreezeFrom ?? null,
          freezeUntil: state.timerFreezeUntil ?? null,
        }
      : null,
    serverNow: Date.now(),
    tiebreak: tbGame ? {
      gameId: tbGame.id,
      contenders,
      needed: contenders.length >= 2,
      decided: results.some(r => r.gameId === tbGame.id),
      ready: (getQuiz(TIEBREAK_SLUG)?.questions.length ?? 0) > 0,
    } : null,
  }
}

async function buildQuiz(
  gameId: number,
  slug: string,
  state: NonNullable<Awaited<ReturnType<typeof getStateRow>>>,
  players: XmasPlayer[],
  teamIds: number[],
  myPlayerId: number | null,
  contenders: number[] | null,
): Promise<XmasQuiz | null> {
  const quiz = getQuiz(slug)
  if (!quiz) return null

  const index = state.questionIndex !== null && state.questionIndex < quiz.questions.length ? state.questionIndex : null
  // Everyone answered → it reveals itself at revealAt, exactly as if the host had pressed Reveal.
  const autoRevealed = state.questionStage === 'question' && state.revealAt !== null && Date.now() >= state.revealAt
  const stage: QuizStage = state.questionStage === 'summary' ? 'summary'
    : index === null ? 'intro'
    : state.questionStage === 'reveal' || autoRevealed ? 'reveal' : 'question'
  const revealed = stage === 'reveal' || stage === 'summary'
  const q = index !== null ? quiz.questions[index] : null
  const answers = await loadAnswers(quiz)
  const names = new Map(players.map(p => [p.id, p.name]))
  const allEligible = eligibleCounts(players, state.hostPlayerId ?? null)
  // In the tie-breaker only the tied teams play, so only they are expected to answer or ranked.
  const eligible = contenders ? new Map([...allEligible].filter(([t]) => contenders.includes(t))) : allEligible
  const rankedTeams = contenders ?? teamIds
  const score = revealed && index !== null ? scoreQuestion(quiz, index, answers, eligible) : null

  return {
    gameId,
    kind: quiz.kind,
    stage,
    index,
    total: quiz.questions.length,
    seconds: quiz.seconds,
    studySeconds: quiz.kind === 'memory' ? quiz.studySeconds : null,
    currency: quiz.kind === 'price' ? quiz.currency : null,
    startedAt: state.questionStartedAt ?? null,
    revealAt: stage === 'question' ? state.revealAt ?? null : null,
    serverNow: Date.now(),
    question: q && stage !== 'summary' ? {
      id: q.id,
      prompt: q.prompt,
      category: 'category' in q ? q.category ?? null : null,
      options: 'options' in q ? q.options : null,
      image: 'image' in q ? q.image ?? null : null,
      // The tray only goes out while it's on the TV and after Reveal, so a phone can't keep it
      // around for the recall phase. The pool mixes in decoys, so it gives nothing away.
      tray: 'items' in q && (revealed || (stage === 'question' && studying(quiz, state.questionStartedAt))) ? q.items : null,
      pool: 'items' in q ? memoryPool(q).pool : null,
    } : null,
    answers: q ? answers.filter(a => a.questionId === q.id).map(a => ({
      playerId: a.playerId,
      teamId: a.teamId,
      playerName: names.get(a.playerId) ?? '?',
      elapsedMs: a.elapsedMs,
      answer: revealed || a.playerId === myPlayerId ? a.answer : null,
      points: score?.players.get(a.playerId) ?? null,
    })) : [],
    eligible: [...eligible].map(([teamId, count]) => ({ teamId, count })),
    correct: revealed && index !== null ? correctAnswer(quiz, index) : null,
    questionPoints: score ? [...score.teams].map(([teamId, points]) => ({ teamId, points })) : [],
    roundTotals: roundTotals(quiz, answers, revealedCount(index, stage), rankedTeams, eligible),
    contenders,
  }
}
