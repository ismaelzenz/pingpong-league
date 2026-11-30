// Quiz scoring. Pure functions, no content or DB imports.

/** Multiple choice: a right answer is worth 10 if instant, sliding to 5 at the buzzer. Wrong = 0. */
export function scoreChoice(correct: boolean, elapsedMs: number, seconds: number): number {
  if (!correct) return 0
  const frac = Math.min(1, Math.max(0, elapsedMs / (seconds * 1000)))
  return Math.round(10 - 5 * frac)
}

/** Memory tray: +1 per tray item picked, −1 per decoy picked, never below 0. */
export function scoreMemory(picked: number[], trayIndexes: Set<number>): number {
  const right = picked.filter(p => trayIndexes.has(p)).length
  return Math.max(0, right - (picked.length - right))
}

/**
 * Teams level at the top of `totals` (two or more), or [] when there's a clear leader or nobody
 * has scored yet.
 */
export function topTied(totals: { teamId: number; points: number }[]): number[] {
  if (totals.length < 2) return []
  const max = Math.max(...totals.map(t => t.points))
  if (max <= 0) return []
  const top = totals.filter(t => t.points === max).map(t => t.teamId)
  return top.length >= 2 ? top : []
}

/**
 * The tie-breaker's contenders: teams level at the top counting every game except the
 * tie-breaker itself (otherwise its +1 would make the tie disappear the moment it's won).
 */
export function tiebreakContenders(
  teamIds: number[],
  results: { gameId: number; teamId: number; points: number }[],
  tiebreakGameId: number,
): number[] {
  const totals = new Map<number, number>(teamIds.map(id => [id, 0]))
  for (const r of results) {
    if (r.gameId !== tiebreakGameId && totals.has(r.teamId)) totals.set(r.teamId, totals.get(r.teamId)! + r.points)
  }
  return topTied([...totals].map(([teamId, points]) => ({ teamId, points })))
}

/** Team averages and round totals keep one decimal (an average of 7 and 8 is 7.5). */
export const round1 = (n: number) => Math.round(n * 10) / 10

/** Points for 1st, 2nd, 3rd closest price guess that doesn't go over. */
export const PRICE_POINTS = [3, 2, 1]

/**
 * Guess the price, Price-is-Right style: guesses over the real price score 0; the rest are ranked
 * closest first. Equal guesses share a rank (and its points).
 */
export function scorePrice(guesses: { teamId: number; guess: number }[], price: number): Map<number, number> {
  const out = new Map<number, number>()
  const valid = guesses.filter(g => g.guess <= price + 1e-9).sort((a, b) => b.guess - a.guess)
  for (const g of guesses) out.set(g.teamId, 0)
  valid.forEach(g => {
    const rank = valid.filter(o => o.guess > g.guess + 1e-9).length
    out.set(g.teamId, PRICE_POINTS[rank] ?? 0)
  })
  return out
}

/**
 * The place for a score among all scores, highest first. Ties share a place and the next team
 * takes the very next place: 12, 12, 9 → 1st, 1st, 2nd (so 5, 5, 3 on the leaderboard), not 3rd.
 */
export function placeOf(points: number, all: number[]): number {
  return new Set(all.filter(p => p > points)).size + 1
}

/** Standings places from point totals (see `placeOf`). */
export function placesFromTotals(totals: { teamId: number; points: number }[]): Map<number, number> {
  const all = totals.map(t => t.points)
  return new Map(totals.map(t => [t.teamId, placeOf(t.points, all)]))
}

/** Parse a typed price: accepts "12,50", "€12.5", " 12 ". Null when it isn't a sensible amount. */
export function parsePrice(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.,]/g, '').replace(',', '.')
  if (!cleaned || (cleaned.match(/\./g)?.length ?? 0) > 1) return null
  const n = Number(cleaned)
  return Number.isFinite(n) && n >= 0 && n < 1_000_000 ? Math.round(n * 100) / 100 : null
}
