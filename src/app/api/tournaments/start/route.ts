import { NextRequest, NextResponse, after } from 'next/server'
import { db } from '@/lib/db'
import { tournaments, participants } from '@/lib/db/schema'
import { requireAdmin } from '@/lib/auth/api'
import { and, eq } from 'drizzle-orm'
import { regenerateSchedule } from '@/lib/services/regenerateSchedule'
import { sendPush } from '@/lib/services/push'
import { afterLeagueChange } from '@/lib/cache'
import { readJson } from '@/lib/http'

export async function POST(req: NextRequest) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const json = await readJson(req)
  if (json instanceof NextResponse) return json
  const tournamentId = Number(json.tournamentId)
  if (!Number.isInteger(tournamentId)) return NextResponse.json({ error: 'Invalid tournament' }, { status: 400 })

  const current = await db.select({ status: tournaments.status }).from(tournaments)
    .where(eq(tournaments.id, tournamentId)).then(r => r[0])
  if (!current) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 })
  // Starting twice (a double click, a retried request) would overwrite startedAt and regenerate
  // the schedule of a season that's already running.
  if (current.status !== 'registration') {
    return NextResponse.json({ error: 'This tournament has already started' }, { status: 409 })
  }

  const pList = await db.select().from(participants).where(eq(participants.tournamentId, tournamentId))
  if (pList.length < 2) {
    return NextResponse.json({ error: 'Need at least 2 participants' }, { status: 400 })
  }

  // Mark tournament active, then build the schedule (skipping any holiday break weeks).
  // The status check is repeated in the update itself, so of two simultaneous starts only one
  // flips the tournament (and goes on to build the schedule and send the pushes).
  const startedAt = new Date().toISOString()
  const started = await db.update(tournaments).set({ status: 'active', startedAt })
    .where(and(eq(tournaments.id, tournamentId), eq(tournaments.status, 'registration')))
    .returning({ id: tournaments.id })
  if (started.length === 0) {
    return NextResponse.json({ error: 'This tournament has already started' }, { status: 409 })
  }

  const result = await regenerateSchedule(tournamentId, startedAt)

  // Let every registered player know the tournament is officially underway. This is a one-off,
  // always-on notification (not user-configurable), so it bypasses per-type preferences.
  const tournament = await db.select({ name: tournaments.name }).from(tournaments)
    .where(eq(tournaments.id, tournamentId)).then(r => r[0])
  // Fire the "tournament started" pushes after the response so starting doesn't block on
  // delivering to every participant.
  after(() => Promise.all(pList.map(p => sendPush(p.userId, {
    title: '🏓 The tournament has started!',
    body: `${tournament?.name ?? 'Your tournament'} is officially underway — check your first matchday and get playing.`,
    url: '/my-games',
  }, 'tournamentStarted'))))

  afterLeagueChange()
  return NextResponse.json({ ok: true, matchdays: result.matchdays })
}
