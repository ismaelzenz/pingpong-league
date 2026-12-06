// Client-safe types and rules for the Christmas games. No server imports here.

export const PHASES = ['lobby', 'teams', 'game', 'leaderboard', 'final'] as const
export type Phase = (typeof PHASES)[number]

/** Points for finishing 1st, 2nd, 3rd… in a game. Teams that tie share the place and its points. */
export const PLACEMENT_POINTS = [5, 3, 1]
export const pointsForPlace = (place: number) => PLACEMENT_POINTS[place - 1] ?? 0

/** Team colours, handed out in order as teams are created. */
export const TEAM_COLORS = ['#dc2626', '#16a34a', '#d97706', '#2563eb', '#9333ea', '#db2777']

export const NAME_MAX = 24

/** The sudden-death game for a tie at the top. Kept out of the normal games list. */
export const TIEBREAK_SLUG = 'tie-breaker'

/** A freeze penalty in a timed physical game (gift wrapping: using your second hand). */
export const FREEZE_MS = 7000

/** Every synchronised countdown (before a question, an automatic reveal, a game timer) counts from this. */
export const COUNT_FROM = 3
/**
 * Screens poll every 1–1.5 s, so they learn about a countdown up to ~1.5 s late. This lead-in
 * ("Ready?") comes first, so by the time the first number shows every screen has it and each number gets a
 * full second everywhere.
 */
const LEAD_MS = 2000
/** Questions, automatic reveals and game timers start this long after they're triggered. */
export const READY_MS = LEAD_MS + COUNT_FROM * 1000

/** What a countdown shows with `msLeft` to go: 'lead' (the "Ready?" before it), 3…1, or null once over. */
export function countdownStep(msLeft: number): 'lead' | number | null {
  if (msLeft <= 0) return null
  if (msLeft > COUNT_FROM * 1000) return 'lead'
  return Math.ceil(msLeft / 1000)
}

export type XmasPlayer = { id: number; name: string; teamId: number | null }
export type XmasTeam = { id: number; name: string; color: string; points: number }
export type XmasResult = { teamId: number; place: number; points: number }
export type XmasGame = {
  id: number
  slug: string
  name: string
  emoji: string
  kind: 'physical' | 'app'
  results: XmasResult[]
  /** Per-team timed games: each team's time (ms) when the host pressed Stop. */
  times: { teamId: number; ms: number }[]
}

export type QuizStage = 'intro' | 'question' | 'reveal' | 'summary'

export type XmasQuizAnswer = {
  playerId: number
  teamId: number
  playerName: string
  elapsedMs: number
  /** Hidden (null) from everyone but the player who gave it until the question is revealed. */
  answer: string | null
  /** After Reveal, multiple choice and memory: this player's own points. */
  points: number | null
}

/** The running app game, when the current game is one. Answers stay server-side until Reveal. */
export type XmasQuiz = {
  gameId: number
  kind: 'choice' | 'price' | 'memory'
  stage: QuizStage
  /** 0-based; null on the intro screen. */
  index: number | null
  total: number
  /** Whole time a question is open (memory: study + recall). */
  seconds: number
  /** Memory only: how long the tray is shown before it's hidden for recall. */
  studySeconds: number | null
  currency: string | null
  /** Epoch ms the current question opened, and the server's clock, so phones can correct theirs. */
  startedAt: number | null
  /** Epoch ms of the automatic reveal once everyone has answered (screens count down to it). */
  revealAt: number | null
  serverNow: number
  question: {
    id: string
    prompt: string
    /** Emoji quiz: whether the emojis are a film or a song. */
    category: 'film' | 'song' | null
    options: string[] | null
    image: string | null
    /** Memory: what's on the tray. Only sent while it's being studied, and after Reveal. */
    tray: { emoji: string; name: string }[] | null
    /** Memory: the recall grid (tray items + decoys, shuffled). Players pick by position. */
    pool: { emoji: string; name: string }[] | null
  } | null
  answers: XmasQuizAnswer[]
  /** How many players on each team are expected to answer (the host sits out). */
  eligible: { teamId: number; count: number }[]
  /** After Reveal: the option index (choice), the price, or the tray's pool positions (memory, JSON). */
  correct: string | null
  /** After Reveal: what each team scored on this question. */
  questionPoints: { teamId: number; points: number }[]
  /** Points so far this round, from revealed questions only. */
  roundTotals: { teamId: number; points: number }[]
  /** Tie-breaker only: the teams playing it. Everyone else watches. */
  contenders: number[] | null
}

/** Name, emoji and slug for any game id, the tie-breaker included (it isn't in `state.games`). */
export function gameMeta(state: XmasState, gameId: number | null): { name: string; emoji: string; slug: string; number: number | null } | null {
  if (gameId === null) return null
  if (state.tiebreak?.gameId === gameId) return { name: 'Tie-breaker', emoji: '⚡', slug: TIEBREAK_SLUG, number: null }
  const i = state.games.findIndex(g => g.id === gameId)
  return i < 0 ? null : { name: state.games[i].name, emoji: state.games[i].emoji, slug: state.games[i].slug, number: i + 1 }
}

export type XmasState = {
  phase: Phase
  currentGameId: number | null
  quiz: XmasQuiz | null
  players: XmasPlayer[]
  /** Sorted by points, highest first. */
  teams: XmasTeam[]
  games: XmasGame[]
  /** The player this phone belongs to, if it has joined. */
  me: XmasPlayer | null
  /** The host's own player: sits out the app games, plays the physical ones. */
  hostPlayerId: number | null
  /** True when this browser is the event's host (shows the Play / Host / TV tabs). */
  viewerIsHost: boolean
  /** The host paused the TV's background music (sound effects still play). */
  musicPaused: boolean
  /**
   * Countdown for a physical game: per team (gift wrapping) or for everyone (snowball toss, glove
   * challenge). Null when no clock is running.
   */
  timer: XmasTimer | null
  /** The server's clock when this state was made, so countdowns agree across devices. */
  serverNow: number
  /**
   * The tie-breaker: which teams are level at the top on the seven games (`contenders`), whether
   * one is needed, and whether it has been played. Null if the tie-breaker game doesn't exist.
   */
  tiebreak: {
    gameId: number
    contenders: number[]
    needed: boolean
    decided: boolean
    /** False until the tie-breaker has questions in content.ts; until then it's left out. */
    ready: boolean
  } | null
}

/** Countdown for a physical game. Times are epoch ms. */
export type XmasTimer = {
  /** The team that's up (gift wrapping), or null for one clock for everyone. */
  teamId: number | null
  /** When the team's time starts (after the countdown); null = team picked, clock not started. */
  startedAt: number | null
  /** When the host paused the clock; null = running. */
  pausedAt: number | null
  /** When the current freeze penalty starts (on a whole second of the clock) and ends; null = none. */
  freezeFrom: number | null
  freezeUntil: number | null
}

/** Ms the clock has run (negative during the countdown), or null if it hasn't been started. */
export function timerElapsed(t: XmasTimer | null, serverNow: number): number | null {
  if (!t?.startedAt) return null
  return (t.pausedAt ?? serverNow) - t.startedAt
}

/** Ms of freeze penalty still to go (paused while the clock is paused); 0 before it starts. */
export function freezeLeft(t: XmasTimer | null, serverNow: number): number {
  if (!t?.freezeUntil) return 0
  const at = t.pausedAt ?? serverNow
  if (t.freezeFrom !== null && at < t.freezeFrom) return 0
  return Math.max(0, t.freezeUntil - at)
}

/** "42.3 s", or "1:02.5" from a minute up. */
export function formatTime(ms: number): string {
  const s = Math.round(ms / 100) / 10
  if (s < 60) return `${s.toFixed(1)} s`
  const m = Math.floor(s / 60)
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`
}
