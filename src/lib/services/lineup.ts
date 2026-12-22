import { NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { participants } from '@/lib/db/schema'

/**
 * Validate an admin-picked line-up: two different players, both enrolled in the tournament.
 * Returns the parsed player ids, or the 400 to send back.
 */
export async function checkLineup(
  tournamentId: number,
  body: { homePlayerId?: unknown; awayPlayerId?: unknown },
): Promise<{ homePlayerId: number; awayPlayerId: number } | NextResponse> {
  const homePlayerId = Number(body.homePlayerId)
  const awayPlayerId = Number(body.awayPlayerId)
  if (!homePlayerId || !awayPlayerId || homePlayerId === awayPlayerId) {
    return NextResponse.json({ error: 'Pick two different players' }, { status: 400 })
  }

  const enrolled = await db.select({ userId: participants.userId }).from(participants)
    .where(eq(participants.tournamentId, tournamentId))
  const ids = new Set(enrolled.map(p => p.userId))
  if (!ids.has(homePlayerId) || !ids.has(awayPlayerId)) {
    return NextResponse.json({ error: 'Both players must be in this tournament' }, { status: 400 })
  }

  return { homePlayerId, awayPlayerId }
}
