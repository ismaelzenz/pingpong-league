'use client'

import { Button } from '@/components/ui/button'
import { useApiAction } from '@/hooks/useApiAction'
import { Trash2 } from 'lucide-react'

interface Props {
  gameId: number
  /** The side recorded as losing: the correction hands them the win. */
  loserNames: string
  onClose: () => void
}

/**
 * Correct or remove a casual game — the ELO-side equivalent of "report a wrong result". Casual
 * games record only who won, so the one correction is giving the win to the other side.
 */
export default function EloGameActions({ gameId, loserNames, onClose }: Props) {
  const { run, loading } = useApiAction()

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Wrong winner? Swap it, or remove the game.</p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={loading}
          onClick={() => run(`/api/elo/games/${gameId}`, {
            method: 'PATCH',
            body: { flip: true },
            success: 'Corrected — ratings recalculated.',
          })}
        >
          {loserNames} won
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={loading}
          onClick={() => run(`/api/elo/games/${gameId}`, {
            method: 'DELETE',
            confirm: 'Remove this game? Everyone’s ratings will be recalculated without it.',
            success: 'Game removed',
          })}
        >
          <Trash2 className="w-3.5 h-3.5 mr-1" /> Remove
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </div>
  )
}
