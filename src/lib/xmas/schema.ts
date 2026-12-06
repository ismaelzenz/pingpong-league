import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'

// Tables for the one-day office Christmas games. Created by `createXmasTables` in db/migrate.ts.
// Kept apart from the league schema so the feature can be deleted wholesale after the event.

export const xmasTeams = sqliteTable('xmas_teams', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  color: text('color').notNull(),
  createdAt: text('created_at').default(sql`(datetime('now'))`).notNull(),
})

export const xmasPlayers = sqliteTable('xmas_players', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  // Random value in the player's cookie — the only thing identifying a phone. No passwords.
  token: text('token').notNull().unique(),
  teamId: integer('team_id'),
  joinedAt: text('joined_at').default(sql`(datetime('now'))`).notNull(),
})

export const xmasGames = sqliteTable('xmas_games', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  emoji: text('emoji').notNull(),
  kind: text('kind', { enum: ['physical', 'app'] }).notNull(),
  sort: integer('sort').notNull(),
})

export const xmasResults = sqliteTable('xmas_results', {
  gameId: integer('game_id').notNull(),
  teamId: integer('team_id').notNull(),
  place: integer('place').notNull(),
  points: integer('points').notNull(),
}, t => [primaryKey({ columns: [t.gameId, t.teamId] })])

/** A team's time in a per-team timed game (gift wrapping, glove challenge), saved on Stop. */
export const xmasTimes = sqliteTable('xmas_times', {
  gameId: integer('game_id').notNull(),
  teamId: integer('team_id').notNull(),
  ms: integer('ms').notNull(),
}, t => [primaryKey({ columns: [t.gameId, t.teamId] })])

export const xmasState = sqliteTable('xmas_state', {
  id: integer('id').primaryKey(),
  phase: text('phase').notNull(),
  currentGameId: integer('current_game_id'),
  updatedAt: text('updated_at').default(sql`(datetime('now'))`).notNull(),
  // Quiz progress when the current game is an app game. Index null = the round's intro screen.
  questionIndex: integer('question_index'),
  questionStage: text('question_stage', { enum: ['question', 'reveal', 'summary'] }),
  /** Epoch ms when the current question opened; the countdown and answer times run from it. */
  questionStartedAt: integer('question_started_at'),
  /**
   * Epoch ms the current question reveals itself: set (a countdown ahead) once every expected player
   * has answered. Null while still waiting, in which case the host reveals by hand.
   */
  revealAt: integer('reveal_at'),
  /** The host's own player. Sits out the app games (they know the answers); plays the rest. */
  hostPlayerId: integer('host_player_id'),
  /**
   * The pong account running the event. Only this admin gets the host panel and the Play/Host
   * tabs; other admins just play. Claimed by the first admin to open /xmas/host.
   */
  hostUserId: integer('host_user_id'),
  /** Host pressed "Pause music": the TV keeps its sound effects but stops the background music. */
  musicPaused: integer('music_paused', { mode: 'boolean' }).notNull().default(false),
  /** Physical-game countdown: the team that's up (gift wrapping), or null for everyone at once. */
  timerTeamId: integer('timer_team_id'),
  /** Epoch ms the team's minute starts (a countdown after Start is pressed); null = not started. */
  timerStartedAt: integer('timer_started_at'),
  /** Epoch ms the host paused the clock; null = running. Resuming shifts startedAt forward. */
  timerPausedAt: integer('timer_paused_at'),
  /** Epoch ms a freeze penalty ends (the clock keeps running meanwhile); null = none. */
  timerFreezeUntil: integer('timer_freeze_until'),
  /** Epoch ms the freeze starts: on a whole second of the clock, just after the press. */
  timerFreezeFrom: integer('timer_freeze_from'),
})

export const xmasAnswers = sqliteTable('xmas_answers', {
  questionId: text('question_id').notNull(),
  playerId: integer('player_id').notNull(),
  /** The team the player was on when they answered. */
  teamId: integer('team_id').notNull(),
  answer: text('answer').notNull(),
  elapsedMs: integer('elapsed_ms').notNull(),
  createdAt: text('created_at').default(sql`(datetime('now'))`).notNull(),
}, t => [primaryKey({ columns: [t.questionId, t.playerId] })])
