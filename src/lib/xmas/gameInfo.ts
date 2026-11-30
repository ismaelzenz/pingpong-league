// "How to play" for every game, shown on the TV slide and the phones. Client-safe: no answers here.
//
// The physical games' rules are PLACEHOLDERS made up for testing: edit them to match how the games
// will really be run. For the app games, keep the times in step with lib/xmas/content.ts.

export type GameInfo = {
  /** One line under the title. */
  summary: string
  steps: string[]
  who: string
  time: string
  win: string
}

/** Keyed by the game's slug in xmas_games. */
export const GAME_INFO: Record<string, GameInfo> = {
  'snowball-toss': {
    summary: 'Throw paper snowballs into the bucket from behind the line.',
    steps: [
      'Each team gets a pile of paper snowballs and one bucket.',
      'Stand behind the tape line and take turns throwing, one snowball each.',
      'Snowballs that bounce out don’t count.',
    ],
    who: 'Whole team, one throw each in turn',
    time: '60 seconds per team',
    win: 'Most snowballs in the bucket',
  },
  'gift-wrap-relay': {
    summary: 'Wrap a present as a relay: each teammate does one step.',
    steps: [
      'Player 1 wraps the paper around the box, player 2 tapes it, player 3 adds the ribbon, player 4 sticks on the tag.',
      'Only the player whose turn it is may touch the present.',
      'Shout “Done!” when the tag is on.',
    ],
    who: 'Whole team, relay style',
    time: 'Against the clock',
    win: 'Fastest team; a messy present (box showing) gets +30 seconds',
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
  },
  'glove-challenge': {
    summary: 'Unwrap as many sweets as you can wearing thick winter gloves.',
    steps: [
      'One player per team puts on the gloves; the bowl of wrapped sweets goes in front of them.',
      'Unwrap sweets one at a time and drop them on the plate.',
      'Swap players every 20 seconds. The gloves stay on!',
    ],
    who: 'Whole team, swapping every 20 seconds',
    time: '60 seconds',
    win: 'Most sweets unwrapped',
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
  },
}
