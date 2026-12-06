'use client'

import { useState } from 'react'
import { postJson, useXmasState } from './useXmasState'
import { QuizPhone } from './QuizViews'
import HostTabs from './HostTabs'
import GameRules from './GameRules'
import { NAME_MAX, type XmasState } from '@/lib/xmas/types'
import { placeOf } from '@/lib/xmas/scoring'

export default function PlayerApp() {
  const { state, offline, refresh, clockOffset } = useXmasState(1000)

  if (!state) {
    return <Centered><p className="text-slate-300">{offline ? 'Can’t connect, retrying…' : 'Loading…'}</p></Centered>
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-4 py-8">
      {state.viewerIsHost && <HostTabs />}
      <header className="text-center">
        <p className="text-4xl">🎄</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Christmas Games</h1>
      </header>
      {offline && (
        <p className="rounded-lg bg-red-950/70 px-3 py-2 text-center text-sm text-red-200">Connection lost, retrying…</p>
      )}
      {!state.me ? <JoinForm onJoined={refresh} />
        : state.quiz ? (
          <>
            <TeamBadge state={state} />
            <QuizPhone state={state} quiz={state.quiz} clockOffset={clockOffset} refresh={refresh} />
          </>
        )
        : <Joined state={state} refresh={refresh} />}
    </main>
  )
}

function JoinForm({ onJoined }: { onJoined: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const err = await postJson('/api/xmas/join', { name })
    setBusy(false)
    if (err) setError(err)
    else onJoined()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
      <label htmlFor="xmas-name" className="text-lg font-medium">What’s your name?</label>
      <input
        id="xmas-name"
        value={name}
        onChange={e => setName(e.target.value)}
        maxLength={NAME_MAX}
        autoComplete="given-name"
        autoFocus
        className="h-12 rounded-xl bg-slate-950/60 px-4 text-lg ring-1 ring-white/15 outline-none focus:ring-2 focus:ring-amber-400"
        placeholder="e.g. Zaia"
      />
      {error && <p className="text-sm text-red-300">{error}</p>}
      <button
        disabled={busy || !name.trim()}
        className="h-12 rounded-xl bg-red-600 text-lg font-semibold transition hover:bg-red-500 disabled:opacity-50"
      >
        {busy ? 'Joining…' : 'Join'}
      </button>
      <p className="text-xs text-slate-400">Already joined on another phone? Type the same name to continue.</p>
    </form>
  )
}

function Joined({ state, refresh }: { state: XmasState; refresh: () => void }) {
  const me = state.me!
  const team = state.teams.find(t => t.id === me.teamId)
  const teammates = state.players.filter(p => p.teamId === me.teamId && p.id !== me.id)
  const current = state.games.find(g => g.id === state.currentGameId)
  const rank = team ? rankOf(state, team.points) : null

  async function leave() {
    await fetch('/api/xmas/join', { method: 'DELETE' })
    refresh()
  }

  return (
    <>
      <section
        className="rounded-2xl p-5 ring-1 ring-white/10"
        style={{ background: team ? `linear-gradient(135deg, ${team.color}cc, ${team.color}55)` : 'rgb(255 255 255 / 0.05)' }}
      >
        <p className="text-sm text-white/80">Hi {me.name}!</p>
        {team ? (
          <>
            <p className="mt-1 text-3xl font-bold">{team.name}</p>
            <p className="mt-2 text-white/90">
              {teammates.length ? `With ${teammates.map(p => p.name).join(', ')}` : 'No teammates yet'}
            </p>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-4xl font-bold tabular-nums">{team.points}</span>
              <span className="text-white/80">points · {ordinal(rank!)} place</span>
            </div>
          </>
        ) : (
          <p className="mt-1 text-xl font-semibold">You’re in! Waiting for the host to pick teams…</p>
        )}
      </section>

      {current && state.phase === 'game' && (
        <section className="rounded-2xl bg-white/5 p-5 text-center ring-1 ring-white/10">
          <p className="text-sm uppercase tracking-widest text-amber-300">Now playing</p>
          <p className="mt-2 text-5xl">{current.emoji}</p>
          <p className="mt-2 text-xl font-semibold">{current.name}</p>
          <GameRules slug={current.slug} variant="phone" />
          {current.kind === 'app' && <p className="mt-3 text-xs text-slate-400">Keep this page open, questions will appear here.</p>}
        </section>
      )}

      {!team && (
        <section className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
          <p className="mb-3 text-sm text-slate-300">{state.players.length} joined so far</p>
          <ul className="flex flex-wrap gap-2">
            {state.players.map(p => (
              <li key={p.id} className="rounded-full bg-white/10 px-3 py-1 text-sm">{p.name}</li>
            ))}
          </ul>
        </section>
      )}

      <button onClick={leave} className="mt-auto text-sm text-slate-400 underline underline-offset-4">
        Not {me.name}?
      </button>
    </>
  )
}

/** Compact "who am I" strip shown above the quiz. */
function TeamBadge({ state }: { state: XmasState }) {
  const team = state.teams.find(t => t.id === state.me?.teamId)
  return (
    <p className="-mt-2 rounded-full px-4 py-2 text-center text-sm font-medium" style={{ background: team ? `${team.color}88` : 'rgb(255 255 255 / 0.08)' }}>
      {state.me?.name}{team ? ` · ${team.name}` : ''}{state.hostPlayerId === state.me?.id ? ' · host' : ''}
    </p>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="flex min-h-screen items-center justify-center p-6">{children}</main>
}

/** Standings place for a points total; tied teams share a place. */
export function rankOf(state: XmasState, points: number) {
  return placeOf(points, state.teams.map(t => t.points))
}

export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
