'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { postJson } from './useXmasState'

/** Shown to an admin who isn't the host. Taking over is deliberate: a confirm, then a reload. */
export default function TakeOverHost({ hostName }: { hostName: string }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)

  async function takeOver() {
    if (!confirm(`Take over hosting from ${hostName}? They will lose the host controls.`)) return
    const err = await postJson('/api/xmas/host', { action: 'claimHost' })
    if (err) setError(err)
    else router.refresh()
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-5xl">🎅</p>
      <h1 className="text-2xl font-bold">{hostName} is hosting</h1>
      <p className="text-slate-300">Only the host gets the controls. To play, go to the player page.</p>
      <a href="/xmas" className="h-12 w-full rounded-xl bg-red-600 py-3 text-lg font-semibold hover:bg-red-500">Go to the game</a>
      <button onClick={takeOver} className="text-sm text-slate-400 underline underline-offset-4">
        Take over hosting (e.g. if {hostName}’s laptop died)
      </button>
      {error && <p className="text-sm text-red-300">{error}</p>}
    </main>
  )
}
