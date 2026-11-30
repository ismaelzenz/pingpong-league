'use client'

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useXmasState } from './useXmasState'
import { ordinal, rankOf } from './PlayerApp'
import { QuizTV } from './QuizViews'
import GameRules from './GameRules'
import { gameMeta, type XmasState } from '@/lib/xmas/types'

export default function ScreenApp() {
  const { state, offline, clockOffset } = useXmasState(1000)

  return (
    <main className="relative flex h-screen flex-col overflow-hidden px-[4vw] py-[4vh]">
      <Snow />
      {offline && (
        <p className="absolute top-3 right-4 z-10 rounded bg-red-900/80 px-3 py-1 text-sm">Reconnecting…</p>
      )}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {!state ? null : state.phase === 'lobby' ? <Lobby state={state} />
          : state.phase === 'teams' ? <Teams state={state} />
          : state.phase === 'game' ? <CurrentGame state={state} clockOffset={clockOffset} />
          : state.phase === 'leaderboard' ? <Leaderboard state={state} />
          : <Final state={state} />}
      </div>
    </main>
  )
}

function Title({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <header className="mb-[4vh] text-center">
      <h1 className="text-[5vw] leading-none font-extrabold tracking-tight drop-shadow-lg">{children}</h1>
      {sub && <p className="mt-[1.5vh] text-[1.8vw] text-slate-300">{sub}</p>}
    </header>
  )
}

function Lobby({ state }: { state: XmasState }) {
  const [joinUrl, setJoinUrl] = useState('')
  const [qrSvg, setQrSvg] = useState('')

  useEffect(() => {
    // window is only known on the client; the QR encodes whatever address the TV itself is on.
    const url = `${window.location.origin}/xmas`
    // eslint-disable-next-line react-hooks/set-state-in-effect -- derived from window, client-only
    setJoinUrl(url.replace(/^https?:\/\//, ''))
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#020617', light: '#ffffff' } })
      .then(setQrSvg)
      .catch(() => setQrSvg(''))
  }, [])

  return (
    <>
      <Title>🎄 Christmas Games 🎄</Title>
      <div className="flex min-h-0 flex-1 items-start gap-[4vw]">
        <div className="flex shrink-0 flex-col items-center gap-[2vh]">
          {qrSvg && (
            <div
              className="size-[22vw] max-h-[52vh] max-w-[52vh] rounded-3xl bg-white p-[1vw] shadow-2xl [&>svg]:size-full"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          )}
          <p className="text-center text-[1.6vw] text-slate-300">
            Scan to join, or go to<br />
            <span className="font-mono font-semibold text-amber-300">{joinUrl}</span>
          </p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="mb-[2vh] text-[1.8vw] text-slate-300">{state.players.length} joined</p>
          <ul className="flex flex-wrap content-start gap-[1vw]">
            {state.players.map(p => (
              <li key={p.id} className="animate-in fade-in zoom-in rounded-full bg-white/10 px-[1.6vw] py-[0.8vh] text-[2vw] font-medium ring-1 ring-white/15">
                {p.name}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  )
}

function Teams({ state }: { state: XmasState }) {
  const unassigned = state.players.filter(p => !state.teams.some(t => t.id === p.teamId))
  const teams = [...state.teams].sort((a, b) => a.id - b.id)
  return (
    <>
      <Title>The Teams</Title>
      <div className="grid flex-1 auto-rows-min gap-[2vw]" style={{ gridTemplateColumns: `repeat(${Math.max(teams.length, 1)}, minmax(0, 1fr))` }}>
        {teams.map(t => (
          <section key={t.id} className="rounded-3xl p-[2vw] ring-1 ring-white/15" style={{ background: `linear-gradient(160deg, ${t.color}dd, ${t.color}44)` }}>
            <h2 className="text-[3vw] leading-tight font-bold">{t.name}</h2>
            <ul className="mt-[2vh] space-y-[1vh] text-[2.2vw]">
              {state.players.filter(p => p.teamId === t.id).map(p => <li key={p.id}>{p.name}</li>)}
            </ul>
          </section>
        ))}
      </div>
      {unassigned.length > 0 && (
        <p className="mt-[2vh] text-center text-[1.5vw] text-slate-400">Still to pick: {unassigned.map(p => p.name).join(', ')}</p>
      )}
    </>
  )
}

function CurrentGame({ state, clockOffset }: { state: XmasState; clockOffset: number }) {
  const idx = state.games.findIndex(g => g.id === state.currentGameId)
  const game = state.games[idx]
  const meta = gameMeta(state, state.currentGameId)
  if (state.quiz && meta) return <QuizTV state={state} quiz={state.quiz} clockOffset={clockOffset} emoji={meta.emoji} name={meta.name} slug={meta.slug} />
  if (!game) return <Leaderboard state={state} />
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <p className="text-[1.6vw] tracking-[0.3em] text-amber-300 uppercase">Game {idx + 1} of {state.games.length}</p>
      <h1 className="mt-[2vh] flex items-center justify-center gap-[2vw] text-[5vw] leading-none font-extrabold tracking-tight">
        <span className="text-[7vw]">{game.emoji}</span>{game.name}
      </h1>
      <div className="mt-[3vh] w-full"><GameRules slug={game.slug} variant="tv" /></div>
      <div className="mt-[4vh] flex gap-[2vw]">
        {state.teams.map(t => (
          <div key={t.id} className="rounded-2xl px-[2vw] py-[1.5vh] text-[1.8vw] ring-1 ring-white/15" style={{ background: `${t.color}66` }}>
            <span className="font-semibold">{t.name}</span> <span className="tabular-nums text-white/80">· {t.points}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Leaderboard({ state }: { state: XmasState }) {
  const max = Math.max(1, ...state.teams.map(t => t.points))
  const played = state.games.filter(g => g.results.length > 0)
  const after = state.games.find(g => g.id === state.currentGameId)
  return (
    <>
      <Title sub={`${after ? `After ${after.emoji} ${after.name} · ` : ''}${played.length} of ${state.games.length} games played`}>Leaderboard</Title>
      {/* The title stays at the top; the bars sit centred in the space below it (nudged up a
          touch with bottom padding, which reads as centred to the eye). */}
      <div className="flex min-h-0 flex-1 items-center pb-[6vh]">
        <ol className="mx-auto w-full max-w-[80vw] space-y-[3.5vh]">
          {state.teams.map(t => (
            <li key={t.id} className="flex items-center gap-[2vw]">
              <span className="w-[6vw] text-right text-[2.8vw] font-bold text-slate-300">{ordinal(rankOf(state, t.points))}</span>
              <div className="relative h-[11vh] flex-1 overflow-hidden rounded-2xl bg-white/5 ring-1 ring-white/10">
                <div
                  className="absolute inset-y-0 left-0 rounded-2xl transition-[width] duration-1000 ease-out"
                  style={{ width: `${Math.max(4, (t.points / max) * 100)}%`, background: t.color }}
                />
                <span className="absolute inset-y-0 left-[1.5vw] flex items-center text-[2.8vw] font-bold drop-shadow">{t.name}</span>
              </div>
              <span className="w-[7vw] text-[3.4vw] font-extrabold tabular-nums">{t.points}</span>
            </li>
          ))}
        </ol>
      </div>
    </>
  )
}

function Final({ state }: { state: XmasState }) {
  const winners = state.teams.filter(t => rankOf(state, t.points) === 1)
  const rest = state.teams.filter(t => rankOf(state, t.points) !== 1)
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <p className="text-[10vw] leading-none">🏆</p>
      <p className="mt-[3vh] text-[2vw] tracking-[0.3em] text-amber-300 uppercase">
        {winners.length > 1 ? 'It’s a tie!' : 'The winners'}
      </p>
      {winners.map(w => (
        <div key={w.id} className="mt-[2vh]">
          <h1 className="text-[7vw] leading-none font-extrabold" style={{ color: w.color, textShadow: '0 0 40px rgb(255 255 255 / 0.25)' }}>{w.name}</h1>
          <p className="mt-[1.5vh] text-[2.2vw] text-slate-200">
            {state.players.filter(p => p.teamId === w.id).map(p => p.name).join(' · ')} — {w.points} points
          </p>
        </div>
      ))}
      <div className="mt-[6vh] flex gap-[3vw] text-[1.8vw] text-slate-300">
        {rest.map(t => <span key={t.id}>{ordinal(rankOf(state, t.points))} {t.name} · {t.points}</span>)}
      </div>
    </div>
  )
}

/** Gentle CSS snowfall behind everything. Fixed positions so server and client agree. */
function Snow() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <style>{`@keyframes xmas-fall { from { transform: translateY(-10vh) } to { transform: translateY(110vh) } }`}</style>
      {Array.from({ length: 40 }, (_, i) => (
        <span
          key={i}
          className="absolute top-0 rounded-full bg-white"
          style={{
            left: `${(i * 37) % 100}%`,
            width: 3 + (i % 4) * 2,
            height: 3 + (i % 4) * 2,
            opacity: 0.15 + (i % 5) * 0.08,
            animation: `xmas-fall ${9 + (i % 7) * 2}s linear ${-(i * 1.3)}s infinite`,
          }}
        />
      ))}
    </div>
  )
}
