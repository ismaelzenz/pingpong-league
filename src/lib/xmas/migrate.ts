// Database setup for the one-day office Christmas games (/xmas). Deliberately separate from the
// league's db/migrate.ts: it only ever creates or changes `xmas_` tables, never runs the ELO
// rebuild, and never touches a league table. Every statement is checked for that before it runs.
//
//   npm run db:xmas          → local (.env.local)
//   npm run db:xmas:prod     → production (.env.production.local)
//
// Safe to run any number of times. The live league app ignores these tables.
import { config } from 'dotenv'
import { createClient, type Client, type InStatement } from '@libsql/client'

const envFile = process.argv[2] || '.env.local'
config({ path: envFile })

/** Every table any statement names must be an xmas_ table (or SQLite's own PRAGMA lookup). */
export function assertXmasOnly(sql: string) {
  const re = /\b(?:FROM|INTO|TABLE|UPDATE|JOIN|REFERENCES)\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_]\w*)|\btable_info\(\s*([A-Za-z_]\w*)/gi
  const named = [...sql.matchAll(re)].map(m => (m[1] ?? m[2]).toLowerCase())
  const foreign = named.filter(n => !n.startsWith('xmas_'))
  if (foreign.length) throw new Error(`Refusing to run: statement names non-xmas table(s) ${foreign.join(', ')}:\n${sql}`)
}

function guarded(client: Client) {
  const text = (s: InStatement) => (typeof s === 'string' ? s : s.sql)
  return {
    execute: (s: InStatement) => { assertXmasOnly(text(s)); return client.execute(s) },
    executeMultiple: (sql: string) => { assertXmasOnly(sql); return client.executeMultiple(sql) },
    batch: (stmts: InStatement[]) => { stmts.forEach(s => assertXmasOnly(text(s))); return client.batch(stmts, 'write') },
  }
}

async function main() {
  console.log(`Christmas tables only, using ${envFile} → ${process.env.TURSO_DATABASE_URL}`)
  const raw = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN || undefined,
  })
  const db = guarded(raw)

  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS xmas_teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS xmas_players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      team_id INTEGER REFERENCES xmas_teams(id) ON DELETE SET NULL,
      joined_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS xmas_games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      emoji TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('physical','app')),
      sort INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS xmas_results (
      game_id INTEGER NOT NULL REFERENCES xmas_games(id),
      team_id INTEGER NOT NULL REFERENCES xmas_teams(id) ON DELETE CASCADE,
      place INTEGER NOT NULL,
      points INTEGER NOT NULL,
      PRIMARY KEY (game_id, team_id)
    );

    -- The single row saying what the TV shows, where the quiz is, and who's hosting.
    CREATE TABLE IF NOT EXISTS xmas_state (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      phase TEXT NOT NULL DEFAULT 'lobby',
      current_game_id INTEGER REFERENCES xmas_games(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      question_index INTEGER,
      question_stage TEXT,
      question_started_at INTEGER,
      host_player_id INTEGER,
      host_user_id INTEGER,
      reveal_at INTEGER,
      music_paused INTEGER NOT NULL DEFAULT 0,
      timer_team_id INTEGER,
      timer_started_at INTEGER,
      timer_paused_at INTEGER,
      timer_freeze_until INTEGER,
      timer_freeze_from INTEGER
    );
    INSERT OR IGNORE INTO xmas_state (id) VALUES (1);

    -- One row per player per quiz question; their first answer is final (the primary key makes
    -- later ones no-ops). question_id is the id in lib/xmas/content.ts.
    CREATE TABLE IF NOT EXISTS xmas_answers (
      question_id TEXT NOT NULL,
      player_id INTEGER NOT NULL,
      team_id INTEGER NOT NULL,
      answer TEXT NOT NULL,
      elapsed_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (question_id, player_id)
    );

    -- Each team's time in a per-team timed game, recorded when the host presses Stop.
    CREATE TABLE IF NOT EXISTS xmas_times (
      game_id INTEGER NOT NULL REFERENCES xmas_games(id),
      team_id INTEGER NOT NULL REFERENCES xmas_teams(id) ON DELETE CASCADE,
      ms INTEGER NOT NULL,
      PRIMARY KEY (game_id, team_id)
    );

    INSERT OR IGNORE INTO xmas_games (slug, name, emoji, kind, sort) VALUES
      ('snowball-toss',   'Snowball Toss',             '☃️', 'physical', 1),
      ('gift-wrap-relay', 'One-Hand Gift Wrap',        '🎁', 'physical', 2),
      ('emoji-quiz',      'Christmas Emoji Quiz',      '🎄', 'app',      3),
      ('memory-tray',     'Christmas Memory Tray',     '🧠', 'app',      4),
      ('glove-challenge', 'Christmas Glove Challenge', '🧤', 'physical', 5),
      ('guess-the-price', 'Guess the Price',           '🏷️', 'app',      6),
      -- Not part of the running order: only played when teams are level at the end.
      ('tie-breaker',     'Tie-breaker',               '⚡', 'app',      99);
  `)

  // ── Upgrades for databases created by earlier versions (the local dev one). No-ops on a new DB.

  // Answers were first one-per-team (test data only), now one per player.
  const answerCols = (await db.execute('PRAGMA table_info(xmas_answers)')).rows
  if (answerCols.some(c => String(c.name) === 'team_id' && Number(c.pk) > 0)) {
    await db.execute('DROP TABLE xmas_answers')
    console.log('Old one-per-team xmas_answers dropped; run again to recreate it')
  }

  // State columns added after the table was first created.
  for (const col of ['question_index INTEGER', 'question_stage TEXT', 'question_started_at INTEGER',
    'host_player_id INTEGER', 'host_user_id INTEGER', 'reveal_at INTEGER', 'music_paused INTEGER NOT NULL DEFAULT 0',
    'timer_team_id INTEGER', 'timer_started_at INTEGER', 'timer_paused_at INTEGER', 'timer_freeze_until INTEGER', 'timer_freeze_from INTEGER']) {
    try { await db.execute(`ALTER TABLE xmas_state ADD COLUMN ${col}`) } catch { /* already there */ }
  }

  // Games dropped from the programme, moving the TV off them first (the state row's foreign key
  // would otherwise block the delete).
  for (const slug of ['minute-to-win', 'pictionary']) {
    await db.batch([
      {
        sql: `UPDATE xmas_state SET phase = 'leaderboard', current_game_id = NULL, question_index = NULL,
                question_stage = NULL, question_started_at = NULL, reveal_at = NULL
              WHERE current_game_id IN (SELECT id FROM xmas_games WHERE slug = ?)`,
        args: [slug],
      },
      { sql: 'DELETE FROM xmas_results WHERE game_id IN (SELECT id FROM xmas_games WHERE slug = ?)', args: [slug] },
      { sql: 'DELETE FROM xmas_games WHERE slug = ?', args: [slug] },
    ])
  }

  // Renamed games (the slug stays, so results and the TV state keep pointing at them).
  await db.execute({ sql: 'UPDATE xmas_games SET name = ? WHERE slug = ?', args: ['One-Hand Gift Wrap', 'gift-wrap-relay'] })

  const games = (await db.execute('SELECT slug FROM xmas_games ORDER BY sort')).rows.map(r => String(r.slug))
  console.log(`Christmas tables ready. Games: ${games.join(', ')}`)
  raw.close()
}

// Runs when invoked as a script; importing it (e.g. to test assertXmasOnly) does nothing.
if (!process.env.XMAS_MIGRATE_IMPORT_ONLY) {
  main().catch(err => {
    console.error(err)
    process.exit(1)
  })
}
