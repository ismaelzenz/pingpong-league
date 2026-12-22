'use client'

import { useState } from 'react'
import { Pipette } from 'lucide-react'
import { useApiAction } from '@/hooks/useApiAction'
import { Button } from '@/components/ui/button'
import PlayerAvatar from '@/components/player/PlayerAvatar'

/** Quick picks. Any other colour comes from the custom picker. */
const COLORS = [
  '#7C3AED', '#2563EB', '#0891B2', '#059669',
  '#65A30D', '#CA8A04', '#EA580C', '#DC2626',
  '#DB2777', '#475569',
]

const same = (a: string | null, b: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase()

export default function ProfileColorForm({ currentColor, name }: { currentColor: string | null; name: string }) {
  const { run, loading } = useApiAction()
  const [saved, setSaved] = useState(currentColor)
  // The colour being looked at. A swatch saves straight away; the custom picker previews while you
  // drag and saves only on Save, so it doesn't send a request for every shade passed on the way.
  const [draft, setDraft] = useState(currentColor ?? COLORS[0])
  const isCustom = !COLORS.some(c => same(c, draft))
  const dirty = !same(draft, saved)

  async function save(color: string) {
    setDraft(color)
    const ok = await run('/api/profile', { method: 'PATCH', body: { avatarColor: color }, success: 'Avatar colour updated' })
    if (ok) setSaved(color)
  }

  const ring = (on: boolean, color: string) => (on ? `0 0 0 3px var(--background), 0 0 0 5px ${color}` : 'none')

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Avatar colour</p>
      <div className="flex flex-wrap items-center gap-2">
        {COLORS.map(color => (
          <button
            key={color}
            type="button"
            disabled={loading}
            onClick={() => save(color)}
            aria-label={`Use ${color}`}
            aria-pressed={same(draft, color)}
            className="w-8 h-8 rounded-full transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ backgroundColor: color, boxShadow: ring(same(draft, color), color) }}
          />
        ))}

        {/* Any colour at all: the native picker inside a swatch that shows the custom pick. */}
        <label
          className="relative flex w-8 h-8 cursor-pointer items-center justify-center rounded-full border border-dashed border-muted-foreground/60 transition-transform hover:scale-110"
          style={isCustom ? { backgroundColor: draft, borderStyle: 'solid', borderColor: draft, boxShadow: ring(true, draft) } : undefined}
          title="Pick any colour"
        >
          {!isCustom && <Pipette className="h-4 w-4 text-muted-foreground" />}
          <input
            type="color"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            disabled={loading}
            aria-label="Pick any colour"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>

      {dirty && isCustom && (
        <div className="flex items-center gap-3 pt-1">
          <PlayerAvatar name={name} avatarColor={draft} className="h-8 w-8" fallbackClassName="text-xs" />
          <Button size="sm" onClick={() => save(draft)} disabled={loading}>Save colour</Button>
          <Button size="sm" variant="ghost" onClick={() => setDraft(saved ?? COLORS[0])} disabled={loading}>Cancel</Button>
        </div>
      )}
    </div>
  )
}
