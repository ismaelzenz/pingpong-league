import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { matchdays, games } from '@/lib/db/schema'
import { requireAdmin } from '@/lib/auth/api'
import { eq } from 'drizzle-orm'
import { todayISO } from '@/lib/dates'
import { afterLeagueChange } from '@/lib/cache'
import { readJson } from '@/lib/http'
import { checkLineup } from '@/lib/services/lineup'

// Admin adds a game to a not-yet-started matchday.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await params
  const matchdayId = parseInt(id)
  const matchday = await db.select().from(matchdays).where(eq(matchdays.id, matchdayId)).then(r => r[0])
  if (!matchday) return NextResponse.json({ error: 'Matchday not found' }, { status: 404 })

  const today = todayISO()
  if (!matchday.weekStart || matchday.weekStart <= today) {
    return NextResponse.json({ error: 'Can only edit future matchdays' }, { status: 400 })
  }

  const json = await readJson(req)
  if (json instanceof NextResponse) return json
  const body = json
  const lineup = await checkLineup(matchday.tournamentId, body)
  if (lineup instanceof NextResponse) return lineup
  const { homePlayerId, awayPlayerId } = lineup

  await db.insert(games).values({
    matchdayId,
    tournamentId: matchday.tournamentId,
    homePlayerId,
    awayPlayerId,
    status: 'pending',
  })

  afterLeagueChange()
  return NextResponse.json({ ok: true })
}
