// Quiz content for the app games. SERVER ONLY: this holds the answers, so import it only from
// server code (state.ts, API routes). The client gets questions through /api/xmas/state, which
// leaves the answer out until the host presses Reveal.
//
// Question ids are stored with each team's answer, so keep them stable once the event has
// started. Reordering questions is fine; changing an id orphans its answers.

export type ChoiceQuestion = {
  id: string
  /** What the TV shows, e.g. an emoji line. */
  prompt: string
  /** Shown above the emojis so players know what they're guessing. */
  category?: 'film' | 'song'
  options: string[]
  /** Index into `options`. */
  answer: number
}

export type PriceQuestion = {
  id: string
  /** Product name shown on the TV. */
  prompt: string
  /** Optional photo, e.g. '/xmas/prices/chocolate.jpg' (files go in public/xmas/prices/). */
  image?: string
  price: number
}

export type MemoryItem = { emoji: string; name: string }

/** One tray: what's on it, plus lookalike decoys mixed in on the phones at recall time. */
export type MemoryTray = {
  id: string
  /** Short label for the TV/host, e.g. 'Tray 1'. */
  prompt: string
  items: MemoryItem[]
  decoys: MemoryItem[]
}

export type Quiz =
  | { kind: 'choice'; seconds: number; questions: ChoiceQuestion[] }
  | { kind: 'price'; seconds: number; currency: string; questions: PriceQuestion[] }
  /** `seconds` is study + recall: the tray is shown for `studySeconds`, then hidden for recall. */
  | { kind: 'memory'; seconds: number; studySeconds: number; questions: MemoryTray[] }

const i = (emoji: string, name: string): MemoryItem => ({ emoji, name })

/** Keyed by the game's slug in xmas_games. */
export const QUIZZES: Record<string, Quiz> = {
  'emoji-quiz': {
    kind: 'choice',
    seconds: 15,
    // 4 films + 2 songs, mixed. Every wrong option could plausibly fit the emojis, and the right
    // answer sits in a different slot each time.
    questions: [
      {
        id: 'emoji-home-alone-2',
        category: 'film',
        // 👦🏼 (not 👦🏻): the blond version, like Kevin. On Windows 👦🏻 has dark hair.
        prompt: '👦🏼✈️🗽🏨🐦',
        options: ['Home Alone', 'Elf', 'Home Alone 2: Lost in New York', 'Miracle on 34th Street'],
        answer: 2,
      },
      {
        id: 'emoji-last-christmas',
        category: 'song',
        prompt: '🎄❤️🎁➡️🗑️💔',
        options: ['Santa Tell Me', 'Last Christmas', 'Fairytale of New York', 'Mistletoe'],
        answer: 1,
      },
      {
        id: 'emoji-frozen',
        category: 'film',
        prompt: '👭❄️🏰🚪⛄',
        options: ['The Snow Queen', 'Snow White and the Huntsman', 'The Snowman', 'Frozen'],
        answer: 3,
      },
      {
        id: 'emoji-christmas-carol',
        category: 'film',
        prompt: '👴🏻💰⛓️👻👻👻',
        options: ['A Christmas Carol', 'Scrooged', 'Ghosts of Girlfriends Past', 'The Nightmare Before Christmas'],
        answer: 0,
      },
      {
        id: 'emoji-all-i-want',
        category: 'song',
        prompt: '🙅‍♀️🎁🎄👉❤️',
        options: ['Santa Baby', 'Jingle Bell Rock', 'All I Want for Christmas Is You', 'It’s Beginning to Look a Lot Like Christmas'],
        answer: 2,
      },
      {
        id: 'emoji-polar-express',
        category: 'film',
        prompt: '🚂❄️🎫🎅🏻🔔',
        options: ['Snowpiercer', 'The Polar Express', 'Klaus', 'Arthur Christmas'],
        answer: 1,
      },
    ],
  },
  // Sudden death for teams level at the top, after the last game. What it will be is still to be
  // decided: while this has no questions, the host's slideshow leaves it out and a tie stays a
  // shared win. Add questions here (different from the emoji quiz's) to switch it on.
  'tie-breaker': {
    kind: 'choice',
    seconds: 15,
    questions: [],
  },
  'memory-tray': {
    kind: 'memory',
    studySeconds: 15,
    seconds: 15 + 25,
    questions: [
      {
        // Warm-up: a few lookalike decoys, the rest are obviously not on the tray.
        id: 'tray-1',
        prompt: 'Tray 1',
        items: [
          i('🎄', 'Christmas tree'), i('🎁', 'Present'), i('🧦', 'Stocking'), i('🔔', 'Bell'),
          i('🕯️', 'Candle'), i('⛄', 'Snowman'), i('🍪', 'Cookie'), i('🦌', 'Reindeer'),
          i('⭐', 'Star'), i('🧣', 'Scarf'), i('🍭', 'Lollipop'), i('🎅', 'Santa'),
        ],
        decoys: [
          i('🌲', 'Pine tree'), i('🤶', 'Mrs Claus'), i('🥠', 'Fortune cookie'),
          i('🧤', 'Gloves'), i('🎀', 'Ribbon'), i('🍬', 'Sweet'), i('🧸', 'Teddy bear'),
          i('🎉', 'Party popper'), i('🍷', 'Red wine'), i('☕', 'Hot drink'), i('🛷', 'Sled'),
          i('🎶', 'Music notes'),
        ],
      },
      {
        // Hard: every decoy is a lookalike of a tray item, and several items (and decoys) were in
        // tray 1, so "was it on this tray or the last one?" is part of the challenge.
        id: 'tray-2',
        prompt: 'Tray 2',
        items: [
          i('🎄', 'Christmas tree'), i('🔔', 'Bell'), i('🕯️', 'Candle'), i('⭐', 'Star'),
          i('🍪', 'Cookie'), i('❄️', 'Snowflake'), i('☕', 'Hot drink'), i('🍷', 'Red wine'),
          i('🥂', 'Champagne glasses'), i('🎶', 'Music notes'), i('🧤', 'Gloves'), i('🎅', 'Santa'),
          i('🧁', 'Cupcake'), i('⛄', 'Snowman'), i('🎁', 'Present'), i('🛷', 'Sled'),
        ],
        decoys: [
          i('🌲', 'Pine tree'), i('🛎️', 'Service bell'), i('🪔', 'Oil lamp'), i('🌟', 'Glowing star'),
          i('🥠', 'Fortune cookie'), i('🌨️', 'Snow cloud'), i('🍵', 'Tea'), i('🍸', 'Cocktail'),
          i('🍾', 'Champagne bottle'), i('🎵', 'Music note'), i('🧣', 'Scarf'), i('🤶', 'Mrs Claus'),
          i('🍰', 'Cake slice'), i('☃️', 'Snowy snowman'), i('🧧', 'Red envelope'), i('🎿', 'Skis'),
        ],
      },
    ],
  },
  'guess-the-price': {
    kind: 'price',
    seconds: 25,
    currency: '€',
    // Albert Heijn products, prices checked on ah.nl (December 2026). Photos go in public/xmas/prices/.
    questions: [
      {
        id: 'price-glashanger-boeken',
        prompt: 'AH Excellent glass ornament: books',
        image: '/xmas/prices/glashanger-boeken.webp',
        price: 3.99,
      },
      {
        id: 'price-kitkat-kerstman',
        prompt: 'KitKat milk chocolate Santa (5-pack)',
        image: '/xmas/prices/kitkat-kerstman.webp',
        price: 4.65,
      },
      {
        id: 'price-lindt-lindor-bottle',
        prompt: 'Lindt Lindor bottle (324 g)',
        image: '/xmas/prices/lindt-lindor-bottle.webp',
        price: 18.99,
      },
    ],
  },
}
