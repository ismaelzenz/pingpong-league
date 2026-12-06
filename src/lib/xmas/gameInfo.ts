// "How to play" for every game, shown on the TV slide and the phones. Client-safe: no answers here.
//
// The physical games' rules are the real ones as agreed with the host. For
// the app games, keep the times in step with lib/xmas/content.ts.

export type GameInfo = {
  /** One line under the title. */
  summary: string
  steps: string[]
  who: string
  time: string
  win: string
  /** How points are earned and how they reach the leaderboard. */
  points: string
  /** Physical games with a countdown on the TV, run from the host panel. */
  timer?: GameTimer
}

export type GameTimer = {
  seconds: number
  /** One team at a time (the TV names the team) rather than one clock for everyone. */
  perTeam: boolean
  /** The host can freeze the team for FREEZE_MS as a penalty. */
  freeze?: boolean
  /** Reminder under the clock on the TV. */
  hint: string
}

const PLACED = 'The host enters the places: 1st 5 · 2nd 3 · 3rd 1 on the leaderboard.'
const ROUND = 'Best round total: 5 · 3 · 1 on the leaderboard (0 points scores nothing).'

/** Keyed by the game's slug in xmas_games. */
export const GAME_INFO: Record<string, GameInfo> = {
  'snowball-toss': {
    summary: 'All teams at once: one minute to throw as many paper snowballs into your bucket as you can.',
    steps: [
      'All teams play at the same time. Each team has its own bucket and pile of paper snowballs.',
      'Stand behind the tape line. Throw one snowball at a time, one player after another: never two at once.',
      'Keep throwing until the minute is up. Snowballs that bounce out don’t count.',
    ],
    who: 'All teams at the same time, whole team throwing in turn',
    time: '1 minute, everyone together',
    win: 'Most snowballs in the bucket',
    points: PLACED,
    timer: { seconds: 60, perTeam: false, hint: '☃️ One snowball at a time!' },
  },
  'gift-wrap-relay': {
    summary: 'Wrap your team’s box in one minute, using only one hand.',
    steps: [
      'One team at a time: the TV shows whose turn it is. The whole team wraps its own box.',
      'One hand only! Use your second hand and the whole team freezes for 7 seconds.',
      'When the minute is up, hands off. The host judges the presents.',
    ],
    who: 'One team at a time, the whole team wraps',
    time: '1 minute per team',
    win: 'The host picks the best-wrapped present',
    points: PLACED,
    timer: { seconds: 60, perTeam: true, freeze: true, hint: '✋ One hand only! Second hand = 7-second freeze' },
  },
  'emoji-quiz': {
    summary: 'Guess the Christmas film or song from the emojis.',
    steps: [
      'The emojis appear on the TV, the answers on your phone.',
      'Everyone answers on their own phone. Your first tap is final.',
      'Right answers score 5 to 10 points: the faster, the more.',
    ],
    who: 'Everyone, on their own phone',
    time: '15 seconds per question',
    win: 'Highest team average',
    points: `Right answer 5–10 (faster scores more), wrong or none 0. Your team scores the average of all its players. ${ROUND}`,
  },
  'memory-tray': {
    summary: 'Memorise the tray on the TV, then pick what was on it.',
    steps: [
      'The tray is shown on the TV for 15 seconds. Phones down, eyes up!',
      'Then it disappears and your phone shows a grid with lookalike decoys mixed in.',
      'Tap everything you remember: +1 for each right item, −1 for each wrong one.',
    ],
    who: 'Everyone, on their own phone',
    time: '15 seconds to look, 25 to answer',
    win: 'Highest team average',
    points: `+1 per right item, −1 per wrong one, never below 0. Your team scores the average of all its players. ${ROUND}`,
  },
  'glove-challenge': {
    summary: 'One player, thick winter gloves, one minute: unwrap as many sweets as you can.',
    steps: [
      'One team at a time: the TV shows whose turn it is. Each team picks ONE player.',
      'That player puts on the gloves and unwraps sweets one at a time onto the plate.',
      'Teammates can cheer but not help. The gloves stay on the whole minute!',
    ],
    who: 'One team at a time, one player per team',
    time: '1 minute per team',
    win: 'Most sweets unwrapped',
    points: PLACED,
    timer: { seconds: 60, perTeam: true, hint: '🧤 The gloves stay on! Only one player' },
  },
  'guess-the-price': {
    summary: 'How much does it cost? Get closest without going over.',
    steps: [
      'A product appears on the TV.',
      'Everyone types their guess on their own phone.',
      'Your team’s closest guess that isn’t over the price counts.',
    ],
    who: 'Everyone, on their own phone',
    time: '25 seconds per product',
    win: '3 · 2 · 1 points per product; over the price scores nothing',
    points: `Only your team's best guess counts: the closest one not over the price. Per product: closest team 3 · next 2 · next 1, all over 0. ${ROUND}`,
  },
  'tie-breaker': {
    summary: 'Level at the top! Sudden-death emoji questions decide the winner.',
    steps: [
      'Only players on the tied teams answer. Everyone else, enjoy the show.',
      'Same as the emoji quiz: right answers score 5 to 10, faster scores more, team average counts.',
      'After each question, the team ahead wins. Still level? Another question.',
    ],
    who: 'Everyone on the tied teams',
    time: '15 seconds per question',
    win: 'First team ahead after a question: +1 on the leaderboard',
    points: 'Scored like the emoji quiz. The team ahead after a question gets +1 on the leaderboard and wins.',
  },
}
