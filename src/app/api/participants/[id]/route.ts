import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { participants, tournaments, games } from '@/lib/db/schema'
import { requireAdmin } from '@/lib/auth/api'
import { eq, and, or } from 'drizzle-orm'
import { regenerateSchedule } from '@/lib/services/regenerateSchedule'
import { rebuildEloLedger } from '@/lib/services/eloLedger'
import { withWriteTransaction } from '@/lib/services/writeTransaction'
import { afterLeagueChange } from '@/lib/cache'

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await params
  const participantId = parseInt(id)
  if (isNaN(participantId)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const participant = await db.select().from(participants).where(eq(participants.id, participantId)).then(r => r[0])
  if (!participant) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const tournament = await db.select().from(tournaments).where(eq(tournaments.id, participant.tournamentId)).then(r => r[0])
  if (!tournament) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 })

  // During registration: simple unenroll (no games exist yet).
  if (tournament.status === 'registration') {
    await db.delete(participants).where(eq(participants.id, participantId))
    afterLeagueChange()
    return NextResponse.json({ ok: true })
  }

  // Finished tournaments are historical records — leave them intact.
  if (tournament.status === 'finished') {
    return NextResponse.json({ error: 'Cannot remove players from a finished tournament' }, { status: 400 })
  }

  // Active tournament: eliminate the player mid-season.
  // 1) Drop every game they were in (so they vanish from played matchdays too, and the
  //    live scoreboard deducts any points others earned against them).
  // 2) Remove them from the roster.
  // 3) Regenerate so the schedule is resized to the new roster — correct matchday count,
  //    games-per-matchday, and byes — preserving the remaining players' played results.
  // 4) Rebuild ELO if any of the deleted games was rated: the ledger would otherwise keep
  //    rating changes from games that no longer exist.
  const { userId, tournamentId } = participant

  // Steps 1 and 2 together, so a failure can't leave someone off the roster with games still on
  // the books (or the other way round). Regenerate runs its own transaction after.
  const deletedGames = await withWriteTransaction(async tx => {
    const deleted = await tx.delete(games)
      .where(and(
        eq(games.tournamentId, tournamentId),
        or(eq(games.homePlayerId, userId), eq(games.awayPlayerId, userId)),
      ))
      .returning({ id: games.id, status: games.status })
    await tx.delete(participants).where(eq(participants.id, participantId))
    return deleted
  })

  const result = await regenerateSchedule(tournamentId, tournament.startedAt)

  if (tournament.countsForElo && deletedGames.some(g => g.status === 'confirmed')) await rebuildEloLedger()

  afterLeagueChange()
  return NextResponse.json({
    ok: true,
    deletedGames: deletedGames.length,
    matchdays: result.matchdays,
  })
}
