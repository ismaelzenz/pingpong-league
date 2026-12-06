import { inArray } from 'drizzle-orm'
import { db } from '@/lib/db'
import { QUIZZES, type MemoryItem, type MemoryTray, type Quiz } from './content'
import { xmasAnswers } from './schema'
import { scoreChoice, scoreMemory, scorePrice } from './scoring'

export type AnswerRow = typeof xmasAnswers.$inferSelect

export function getQuiz(slug: string): Quiz | null {
  return QUIZZES[slug] ?? null
}

export function questionIds(quiz: Quiz): string[] {
  return quiz.questions.map(q => q.id)
}

export async function loadAnswers(quiz: Quiz): Promise<AnswerRow[]> {
  const ids = questionIds(quiz)
  if (!ids.length) return []
  return db.select().from(xmasAnswers).where(inArray(xmasAnswers.questionId, ids))
}

/**
 * teamId → how many of its players are expected to answer: everyone on the team except the host,
 * who sits out the app games. Used as the divisor for team averages.
 */
export function eligibleCounts(players: { id: number; teamId: number | null }[], hostPlayerId: number | null) {
  const out = new Map<number, number>()
  for (const p of players) {
    if (p.teamId === null || p.id === hostPlayerId) continue
    out.set(p.teamId, (out.get(p.teamId) ?? 0) + 1)
  }
  return out
}

export type QuestionScore = {
  /** teamId → the team's points for this question. */
  teams: Map<number, number>
  /** playerId → that player's own points (multiple choice only). */
  players: Map<number, number>
}

/**
 * Score one question.
 * - Multiple choice: each player scores 500–1000 for a right answer (faster = more). The team gets
 *   the average over its eligible players, so someone who doesn't answer counts as 0 and team
 *   size doesn't matter.
 * - Price: each team's best guess (closest without going over) is ranked against the other teams.
 */
export function scoreQuestion(quiz: Quiz, index: number, answers: AnswerRow[], eligible: Map<number, number>): QuestionScore {
  const mine = answers.filter(a => a.questionId === quiz.questions[index]?.id)
  const byTeam = new Map<number, AnswerRow[]>()
  for (const a of mine) byTeam.set(a.teamId, [...(byTeam.get(a.teamId) ?? []), a])

  // Per-player scoring, team = average over its eligible players.
  if (quiz.kind === 'choice' || quiz.kind === 'memory') {
    let players: Map<number, number>
    if (quiz.kind === 'choice') {
      const q = quiz.questions[index]
      players = new Map(mine.map(a => [a.playerId, scoreChoice(Number(a.answer) === q.answer, a.elapsedMs, quiz.seconds)]))
    } else {
      const onTray = new Set(memoryPool(quiz.questions[index]).trayIndexes)
      players = new Map(mine.map(a => [a.playerId, scoreMemory(parsePicks(a.answer), onTray)]))
    }
    const teams = new Map<number, number>()
    for (const [teamId, rows] of byTeam) {
      const sum = rows.reduce((s, a) => s + players.get(a.playerId)!, 0)
      // Never divide by fewer than actually answered (someone may have moved team mid-round).
      const divisor = Math.max(eligible.get(teamId) ?? 0, rows.length)
      // Exact: rounding here could tie teams that aren't level. Screens round for display.
      teams.set(teamId, sum / divisor)
    }
    return { teams, players }
  }

  const price = quiz.questions[index].price
  const teamGuesses = [...byTeam].map(([teamId, rows]) => {
    const guesses = rows.map(a => Number(a.answer))
    const valid = guesses.filter(g => g <= price + 1e-9)
    // Best guess that isn't over; if they all went over, any of them (it scores 0 either way).
    return { teamId, guess: valid.length ? Math.max(...valid) : Math.min(...guesses) }
  })
  return { teams: scorePrice(teamGuesses, price), players: new Map() }
}

/**
 * The correct answer as shown after Reveal: the option index (choice), the price, or for a memory
 * tray the JSON list of pool positions that were on the tray.
 */
export function correctAnswer(quiz: Quiz, index: number): string {
  if (quiz.kind === 'choice') return String(quiz.questions[index].answer)
  if (quiz.kind === 'price') return String(quiz.questions[index].price)
  return JSON.stringify(memoryPool(quiz.questions[index]).trayIndexes)
}

/**
 * The recall grid for a tray: its items and decoys shuffled together. Seeded by the tray id, so
 * every phone and every poll gets the same order without storing it.
 */
export function memoryPool(tray: MemoryTray): { pool: MemoryItem[]; trayIndexes: number[] } {
  const all = [...tray.items.map(item => ({ item, onTray: true })), ...tray.decoys.map(item => ({ item, onTray: false }))]
  let seed = [...tray.id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7)
  const rand = () => {
    // mulberry32
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  for (let k = all.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1))
    ;[all[k], all[j]] = [all[j], all[k]]
  }
  return { pool: all.map(a => a.item), trayIndexes: all.flatMap((a, idx) => (a.onTray ? [idx] : [])) }
}

/** Memory: whether the tray is still in its study window (shown on the TV, answers not open yet). */
export function studying(quiz: Quiz, startedAt: number | null, now = Date.now()): boolean {
  return quiz.kind === 'memory' && startedAt !== null && now - startedAt < quiz.studySeconds * 1000
}

/** A stored memory answer: JSON list of pool positions. Anything malformed counts as no picks. */
export function parsePicks(raw: string): number[] {
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v.filter(n => Number.isInteger(n)) : []
  } catch {
    return []
  }
}

/**
 * How many questions count towards the round so far: everything before the current one, plus the
 * current one once revealed. The summary counts everything up to and including the last shown.
 */
export function revealedCount(index: number | null, stage: string | null): number {
  if (index === null) return 0
  return stage === 'reveal' || stage === 'summary' ? index + 1 : index
}

/** Round totals over the first `count` questions, for every team given (0 if they scored nothing). */
export function roundTotals(quiz: Quiz, answers: AnswerRow[], count: number, teamIds: number[], eligible: Map<number, number>) {
  const totals = new Map<number, number>(teamIds.map(id => [id, 0]))
  for (let i = 0; i < Math.min(count, quiz.questions.length); i++) {
    for (const [teamId, pts] of scoreQuestion(quiz, i, answers, eligible).teams) {
      if (totals.has(teamId)) totals.set(teamId, totals.get(teamId)! + pts)
    }
  }
  return [...totals].map(([teamId, points]) => ({ teamId, points }))
}
