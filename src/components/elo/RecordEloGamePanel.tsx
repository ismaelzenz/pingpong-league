'use client'

import { useState, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import RecordEloGameForm from '@/components/elo/RecordEloGameForm'

interface Props {
  members: { id: number; name: string; email: string }[]
  me: { id: number; name: string }
  /** What sits on the left of the toolbar row (the page's tab bar). */
  children?: ReactNode
}

/**
 * The ELO page's toolbar: its tabs on the left and "Record a game" on the right, which opens the
 * form right under it. Recording is the one thing people come here to *do*, so it's a button at the
 * top of every tab rather than a card somewhere down the page.
 */
export default function RecordEloGamePanel({ members, me, children }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {children}
        <Button onClick={() => setOpen(o => !o)} variant={open ? 'outline' : 'default'} aria-expanded={open}>
          {open ? <X className="mr-1.5 h-4 w-4" /> : <Plus className="mr-1.5 h-4 w-4" />}
          {open ? 'Close' : 'Record a game'}
        </Button>
      </div>

      {open && (
        <Card className="animate-in fade-in slide-in-from-top-1 duration-200">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Record an ELO game</CardTitle>
            <p className="text-sm text-muted-foreground">
              Played someone outside the league? Log it here and it counts toward everyone&apos;s rating.
            </p>
          </CardHeader>
          <CardContent>
            <RecordEloGameForm members={members} me={me} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
