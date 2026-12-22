'use client'

import { Button } from '@/components/ui/button'
import { UserX } from 'lucide-react'
import { useApiAction } from '@/hooks/useApiAction'

interface Props {
  participantId: number
  playerName: string
}

export default function UnenrollButton({ participantId, playerName }: Props) {
  const { run, loading } = useApiAction()

  return (
    <Button
      variant="ghost"
      size="sm"
      className="text-red-500 hover:text-red-600 hover:bg-red-50 h-7 px-2 text-xs"
      disabled={loading}
      onClick={() => run(`/api/participants/${participantId}`, {
        method: 'DELETE',
        confirm: `Unenroll ${playerName} from the tournament?\n\nThey come off the roster. No games exist yet, so nothing else changes.`,
        success: `${playerName} unenrolled`,
      })}
    >
      <UserX className="w-3.5 h-3.5 mr-1" />
      {loading ? 'Unenrolling…' : 'Unenroll'}
    </Button>
  )
}
