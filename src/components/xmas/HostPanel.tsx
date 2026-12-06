'use client'

import { useEffect, useRef, useState } from 'react'
import { postJson, useXmasState } from './useXmasState'
import HostTabs from './HostTabs'
import { formatTime, freezeLeft, NAME_MAX, pointsForPlace, timerElapsed, type Phase, type XmasGame, type XmasState } from '@/lib/xmas/types'
import { topTied } from '@/lib/xmas/scoring'
import { GAME_INFO } from '@/lib/xmas/gameInfo'

type Act = (body: Record<string, unknown>) => Promise<boolean>

export default function HostPanel() {
  const { state, offline, refresh, clockOffset } = useXmasState(1500)
  const [error, setError] = useState<string | null>(null)

  const act: Act = async body => {
    const err = await postJson('/api/xmas/host', body)
    setError(err)
    await refresh()
    return !err
  }

  if (!state) return <main className="p-6 text-slate-300">{offline ? 'Can’t connect, retrying…' : 'Loading…'}</main>

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
      <HostTabs />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">🎅 Host panel</h1>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          I’m playing as
          <select
            className={`${input} w-40`}
            value={state.hostPlayerId ?? ''}
            onChange={e => act({ action: 'setHostPlayer', playerId: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">(not playing)</option>
            {state.players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      </header>
      {state.hostPlayerId !== null && (
        <p className="-mt-4 text-xs text-slate-400">
          {state.players.find(p => p.id === state.hostPlayerId)?.name} sits out the app games and isn’t counted in their team’s average. This browser’s Play tab is now them.
        </p>
      )}

      {(error || offline) && (
        <p className="sticky top-2 z-10 rounded-lg bg-red-950 px-3 py-2 text-sm text-red-200 ring-1 ring-red-800">
          {error ?? 'Connection lost, retrying…'}
        </p>
      )}

      <OnScreen state={state} act={act} />
      <TeamsCard state={state} act={act} />
      <GamesCard state={state} act={act} />
      <ResetCard act={act} />
      <SlideBar state={state} act={act} clockOffset={clockOffset} />
    </main>
  )
}

function Card({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-slate-950/50 p-4 ring-1 ring-white/10">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

const btn = 'h-9 rounded-lg px-3 text-sm font-medium transition disabled:opacity-40'
const btnPrimary = `${btn} bg-red-600 hover:bg-red-500`
const btnQuiet = `${btn} bg-white/10 hover:bg-white/20`
const input = 'h-9 min-w-0 rounded-lg bg-slate-900 px-3 text-sm ring-1 ring-white/15 outline-none focus:ring-2 focus:ring-amber-400'

const SCREEN_PHASES: { phase: Exclude<Phase, 'game'>; label: string }[] = [
  { phase: 'lobby', label: 'Lobby (join)' },
  { phase: 'teams', label: 'Teams' },
  { phase: 'leaderboard', label: 'Leaderboard' },
  { phase: 'final', label: 'Final winner' },
]

function OnScreen({ state, act }: { state: XmasState; act: Act }) {
  const current = state.games.find(g => g.id === state.currentGameId)
  return (
    <Card title="On the TV">
      <p className="mb-3 text-sm text-slate-300">
        Showing: <span className="font-semibold text-amber-300">
          {state.phase === 'game' && current ? `${current.emoji} ${current.name}` : SCREEN_PHASES.find(p => p.phase === state.phase)?.label}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        {SCREEN_PHASES.map(p => (
          <button
            key={p.phase}
            onClick={() => act({ action: 'setPhase', phase: p.phase })}
            className={state.phase === p.phase ? `${btn} bg-amber-500 text-slate-950` : btnQuiet}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-400">To show a game, use “Show on TV” in the games list.</p>
    </Card>
  )
}

function TeamsCard({ state, act }: { state: XmasState; act: Act }) {
  const [teamName, setTeamName] = useState('')
  const [playerName, setPlayerName] = useState('')
  const teams = [...state.teams].sort((a, b) => a.id - b.id)
  const unassigned = state.players.filter(p => !teams.some(t => t.id === p.teamId)).length

  return (
    <Card title={`Players & teams`} aside={<span className="text-sm text-slate-400">{state.players.length} joined · {unassigned} without a team</span>}>
      <form
        className="mb-4 flex gap-2"
        onSubmit={async e => { e.preventDefault(); if (await act({ action: 'createTeam', name: teamName })) setTeamName('') }}
      >
        <input className={`${input} flex-1`} value={teamName} onChange={e => setTeamName(e.target.value)} maxLength={NAME_MAX} placeholder="New team name" />
        <button className={btnPrimary} disabled={!teamName.trim()}>Add team</button>
      </form>

      {teams.length > 0 && (
        <ul className="mb-4 flex flex-wrap gap-2">
          {teams.map(t => (
            <li key={t.id} className="flex items-center gap-1 rounded-full py-1 pr-1 pl-3 text-sm" style={{ background: `${t.color}55` }}>
              <span className="size-2.5 rounded-full" style={{ background: t.color }} />
              <span className="font-medium">{t.name}</span>
              <button
                title="Rename"
                className="rounded-full px-1.5 text-white/70 hover:bg-white/15"
                onClick={() => {
                  const name = prompt('Rename team', t.name)
                  if (name && name.trim() !== t.name) act({ action: 'renameTeam', teamId: t.id, name })
                }}
              >✎</button>
              <button
                title="Delete team"
                className="rounded-full px-1.5 text-white/70 hover:bg-white/15"
                onClick={() => { if (confirm(`Delete team “${t.name}”? Its players become unassigned and its points are lost.`)) act({ action: 'deleteTeam', teamId: t.id }) }}
              >✕</button>
            </li>
          ))}
        </ul>
      )}

      {state.players.length === 0 ? (
        <p className="text-sm text-slate-400">Nobody has joined yet. Share <span className="font-mono">/xmas</span> or put the lobby on the TV.</p>
      ) : (
        <ul className="divide-y divide-white/5">
          {state.players.map(p => (
            <li key={p.id} className="flex items-center gap-2 py-1.5">
              <span className="flex-1 truncate">{p.name}</span>
              <select
                className={`${input} w-44`}
                value={p.teamId ?? ''}
                onChange={e => act({ action: 'assignPlayer', playerId: p.id, teamId: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">No team</option>
                {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button
                title="Remove player"
                className="size-9 rounded-lg text-slate-400 hover:bg-white/10"
                onClick={() => { if (confirm(`Remove ${p.name}?`)) act({ action: 'removePlayer', playerId: p.id }) }}
              >✕</button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-4 flex gap-2"
        onSubmit={async e => { e.preventDefault(); if (await act({ action: 'addPlayer', name: playerName })) setPlayerName('') }}
      >
        <input className={`${input} flex-1`} value={playerName} onChange={e => setPlayerName(e.target.value)} maxLength={NAME_MAX} placeholder="Add someone without a phone" />
        <button className={btnQuiet} disabled={!playerName.trim()}>Add player</button>
      </form>
    </Card>
  )
}

function GamesCard({ state, act }: { state: XmasState; act: Act }) {
  return (
    <Card title="Games" aside={<span className="text-xs text-slate-400">Places score 5 / 3 / 1 · ties share · a team that scored nothing: “– (+0)”</span>}>
      <ul className="flex flex-col gap-3">
        {state.games.map((g, i) => (
          <GameRow key={g.id} game={g} index={i} state={state} act={act} />
        ))}
      </ul>
    </Card>
  )
}

function GameRow({ game, index, state, act }: { game: XmasGame; index: number; state: XmasState; act: Act }) {
  const live = state.phase === 'game' && state.currentGameId === game.id
  const saved = Object.fromEntries(game.results.map(r => [r.teamId, String(r.place)]))
  const [draft, setDraft] = useState<Record<number, string> | null>(null)
  const places = draft ?? saved
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved)
  const teams = [...state.teams].sort((a, b) => a.id - b.id)

  async function save() {
    const ok = await act({
      action: 'setResults',
      gameId: game.id,
      places: Object.fromEntries(Object.entries(places).map(([t, p]) => [t, p ? Number(p) : null])),
    })
    if (ok) setDraft(null)
  }

  return (
    <li className={`rounded-xl p-3 ring-1 ${live ? 'bg-amber-500/10 ring-amber-400/60' : 'bg-white/5 ring-white/10'}`}>
      <div className="flex items-center gap-3">
        <span className="text-2xl">{game.emoji}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{index + 1}. {game.name}</p>
          <p className="text-xs text-slate-400">
            {game.kind === 'app' ? 'App game' : 'Played in the room'}
            {game.results.length > 0 && ' · ✓ scored'}
          </p>
        </div>
        <button
          onClick={() => act({ action: 'setPhase', phase: 'game', gameId: game.id })}
          className={live ? `${btn} bg-amber-500 text-slate-950` : btnQuiet}
        >
          {live ? 'On TV' : 'Show on TV'}
        </button>
      </div>

      {live && state.quiz && <QuizControls state={state} act={act} />}

      {teams.length > 0 && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {teams.map(t => (
            <label key={t.id} className="flex flex-col gap-1 text-xs">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: t.color }} />{t.name}</span>
              <select
                className={`${input} w-24`}
                value={places[t.id] ?? ''}
                onChange={e => setDraft({ ...places, [t.id]: e.target.value })}
              >
                <option value="">– (+0)</option>
                {teams.map((_, n) => (
                  <option key={n} value={n + 1}>{n + 1}{['st', 'nd', 'rd'][n] ?? 'th'} (+{pointsForPlace(n + 1)})</option>
                ))}
              </select>
            </label>
          ))}
          <button className={btnPrimary} disabled={!dirty} onClick={save}>Save</button>
          {dirty && <button className={btnQuiet} onClick={() => setDraft(null)}>Undo</button>}
          {game.kind === 'app' && (
            <button
              className={`${btn} ml-auto text-slate-400 hover:bg-white/10`}
              onClick={() => { if (confirm(`Clear every answer and the placement for ${game.name}, so it can be played again?`)) act({ action: 'quizClear', gameId: game.id }) }}
            >
              Clear round
            </button>
          )}
        </div>
      )}
    </li>
  )
}

/** Step-by-step quiz driving, shown on the game that's on the TV. */
function QuizControls({ state, act }: { state: XmasState; act: Act }) {
  const quiz = state.quiz!
  const { status, primary } = quizStep(quiz)

  return (
    <div className="mt-3 rounded-lg bg-slate-950/60 p-3 ring-1 ring-amber-400/30">
      <p className="text-sm text-amber-200">{status}</p>
      {quiz.total === 0 && <p className="mt-1 text-sm text-red-300">No questions in this quiz yet.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {primary && quiz.total > 0 && (
          <button className={`${btnPrimary} h-11 px-5 text-base`} onClick={() => act({ action: primary.action })}>{primary.label}</button>
        )}
        {quiz.stage !== 'summary' && quiz.stage !== 'intro' && (
          <button
            className={btnQuiet}
            onClick={() => { if (confirm('End the round now and save placements from the questions so far?')) act({ action: 'quizSummary' }) }}
          >
            End round early
          </button>
        )}
      </div>
    </div>
  )
}

/** Where a running quiz is, and the step that moves it on (null once the round results are up). */
function quizStep(quiz: NonNullable<XmasState['quiz']>): { status: string; primary: { label: string; action: string } | null } {
  const answered = quiz.answers.length
  const expected = quiz.eligible.reduce((s, e) => s + e.count, 0)
  const isLast = quiz.index !== null && quiz.index + 1 >= quiz.total

  const noun = quiz.kind === 'memory' ? 'tray' : 'question'
  const Noun = noun[0].toUpperCase() + noun.slice(1)
  let status: string
  let primary: { label: string; action: string } | null
  switch (quiz.stage) {
    case 'intro':
      status = `Intro on the TV · ${quiz.total} ${noun}s`
      primary = { label: `Start ${noun} 1`, action: 'quizNext' }
      break
    case 'question':
      status = `${Noun} ${quiz.index! + 1} of ${quiz.total} open · ${answered} of ${expected} players answered`
        + (quiz.revealAt !== null ? ' · everyone’s in, revealing automatically'
          : quiz.kind === 'memory' ? ` · shown ${quiz.studySeconds}s, then ${quiz.seconds - (quiz.studySeconds ?? 0)}s to answer` : '')
      primary = { label: 'Reveal answer', action: 'quizReveal' }
      break
    case 'reveal':
      status = `${Noun} ${quiz.index! + 1} of ${quiz.total} revealed`
      if (quiz.contenders) {
        // Sudden death: done as soon as one tied team is ahead; otherwise play on.
        const level = topTied(quiz.roundTotals).length > 0 || !quiz.roundTotals.some(t => t.points > 0)
        if (!level) primary = { label: 'Finish tie-breaker 🏆', action: 'quizSummary' }
        else if (!isLast) {
          status += ' · still level!'
          primary = { label: `Still level: question ${quiz.index! + 2}`, action: 'quizNext' }
        } else {
          status += ' · still level and out of questions. Add more in content.ts, or settle it in the room.'
          primary = null
        }
        break
      }
      primary = isLast
        ? { label: 'Save placements & show leaderboard', action: 'quizSummary' }
        : { label: `Next: ${noun} ${quiz.index! + 2}`, action: 'quizNext' }
      break
    default:
      status = 'Round finished · placements saved below · the TV shows the leaderboard'
      primary = null
  }

  return { status, primary: quiz.total > 0 ? primary : null }
}

// ─── Slideshow: Next / Previous through the whole day ────────────────────────

type Slide =
  | { kind: 'lobby' }
  | { kind: 'teams' }
  | { kind: 'final' }
  | { kind: 'game'; gameId: number }
  | { kind: 'leaderboard'; gameId: number }

/** The running order: lobby, teams, then each game followed by the leaderboard, then the winner. */
function buildSlides(state: XmasState): Slide[] {
  return [
    { kind: 'lobby' },
    { kind: 'teams' },
    ...state.games.flatMap(g => [{ kind: 'game' as const, gameId: g.id }, { kind: 'leaderboard' as const, gameId: g.id }]),
    // Only when teams are level at the top and a tie-breaker has been set up (or it's already been
    // played, so Back still finds it).
    ...(state.tiebreak && ((state.tiebreak.needed && state.tiebreak.ready) || state.tiebreak.decided)
      ? [{ kind: 'game' as const, gameId: state.tiebreak.gameId }]
      : []),
    { kind: 'final' },
  ]
}

/** Which slide the TV is on. A leaderboard with no game attached counts as after the last scored game. */
function currentSlide(state: XmasState, slides: Slide[]): number {
  const lastScored = [...state.games].reverse().find(g => g.results.length)?.id ?? null
  return slides.findIndex(s => {
    if (s.kind !== state.phase) return false
    if (!('gameId' in s)) return true
    return s.kind === 'game' ? s.gameId === state.currentGameId : s.gameId === (state.currentGameId ?? lastScored)
  })
}

function slideLabel(state: XmasState, s: Slide): string {
  if (s.kind === 'lobby') return 'Lobby (join)'
  if (s.kind === 'teams') return 'Teams'
  if (s.kind === 'final') return 'Final winner 🏆'
  if (s.gameId === state.tiebreak?.gameId) {
    const names = state.teams.filter(t => state.tiebreak!.contenders.includes(t.id)).map(t => t.name)
    return `⚡ Tie-breaker${names.length ? `: ${names.join(' vs ')}` : ''}`
  }
  const i = state.games.findIndex(g => g.id === s.gameId)
  const g = state.games[i]
  return s.kind === 'game' ? `${g.emoji} ${i + 1}. ${g.name}` : `Leaderboard after ${g.name}`
}

const slideBody = (s: Slide) =>
  s.kind === 'game' || s.kind === 'leaderboard'
    ? { action: 'setPhase', phase: s.kind, gameId: s.gameId }
    : { action: 'setPhase', phase: s.kind }

/**
 * Fixed bar at the bottom of the host panel. Next walks the day in order; inside an app game it
 * first steps the quiz (start, reveal, next question, finish) and only then moves on. Arrow keys,
 * Space and PageUp/PageDown (presentation clickers) work too.
 */
function SlideBar({ state, act, clockOffset }: { state: XmasState; act: Act; clockOffset: number }) {
  const slides = buildSlides(state)
  const idx = currentSlide(state, slides)
  const here = idx >= 0 ? slides[idx] : null
  const quiz = here?.kind === 'game' && state.quiz?.gameId === here.gameId ? state.quiz : null
  const step = quiz ? quizStep(quiz).primary : null
  const nextSlide = slides[idx + 1] ?? null
  const prevSlide = idx > 0 ? slides[idx - 1] : null
  const [busy, setBusy] = useState(false)

  const nextLabel = step ? step.label : nextSlide ? slideLabel(state, nextSlide) : null

  async function goNext() {
    if (busy) return
    setBusy(true)
    try {
      if (step) {
        await act({ action: step.action })
        return
      }
      if (idx < 0) {
        await act(slideBody(slides[0]))
        return
      }
      if (!nextSlide) return
      // Leaving a physical game for its leaderboard without placements is almost always a slip.
      if (here?.kind === 'game' && nextSlide.kind === 'leaderboard') {
        const g = state.games.find(x => x.id === here.gameId)
        if (g && !g.results.length && !confirm(`No placements entered for ${g.name} yet. Show the leaderboard anyway?`)) return
      }
      await act(slideBody(nextSlide))
    } finally {
      setBusy(false)
    }
  }

  async function goPrev() {
    if (busy || !prevSlide) return
    if (quiz && quiz.stage === 'question' && !confirm('A question is still open. Leave this game anyway?')) return
    setBusy(true)
    try { await act(slideBody(prevSlide)) } finally { setBusy(false) }
  }

  // Keyboard / presentation clicker. Ignored while typing in a field.
  const latest = { goNext, goPrev }
  useKeyNav(latest)

  return (
    <div className="sticky bottom-3 z-20 rounded-2xl bg-slate-950/95 p-3 shadow-2xl ring-1 ring-amber-400/40 backdrop-blur">
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-400">
        <span>On the TV · {idx >= 0 ? `${idx + 1} / ${slides.length}` : 'off the running order'} · ← → or a clicker</span>
        <button
          onClick={() => act({ action: 'setMusicPaused', paused: !state.musicPaused })}
          className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition ${state.musicPaused ? 'bg-amber-500 text-slate-950 ring-amber-300' : 'bg-white/5 text-slate-300 ring-white/15 hover:bg-white/15'}`}
          title="Background music on the TV. Sound effects keep playing."
        >
          {state.musicPaused ? '▶ Resume music' : '⏸ Pause music'}
        </button>
      </div>
      <p className="truncate text-lg font-semibold">{here ? slideLabel(state, here) : 'Something outside the running order'}</p>
      {quiz && <p className="mt-0.5 text-sm text-amber-200">{quizStep(quiz).status}</p>}
      {here?.kind === 'final' && state.tiebreak?.needed && !state.tiebreak.decided && (
        <p className="mt-0.5 text-sm text-amber-200">
          {state.tiebreak.ready
            ? '⚡ Teams are level at the top. Go Back to play the tie-breaker, or leave it as a shared win.'
            : '⚡ Teams are level at the top. No tie-breaker is set up, so the TV shows a shared win.'}
        </p>
      )}
      <div className="mb-3" />
      {here?.kind === 'game' && state.phase === 'game' && state.currentGameId === here.gameId && (
        <TimerControls state={state} act={act} clockOffset={clockOffset} gameId={here.gameId} />
      )}
      <div className="flex gap-2">
        <button onClick={goPrev} disabled={busy || !prevSlide} className={`${btnQuiet} h-12 px-4 text-base`}>
          ◀ Back
        </button>
        <button onClick={goNext} disabled={busy || (!nextLabel && idx >= 0)} className={`${btnPrimary} h-12 min-w-0 flex-1 px-4 text-base`}>
          <span className="block truncate">{idx < 0 ? 'Start from the lobby' : nextLabel ? `${step ? '' : 'Next: '}${nextLabel} ▶` : 'End of the day 🎉'}</span>
        </button>
      </div>
    </div>
  )
}

/**
 * A physical game's countdown on the TV. Gift wrapping is per team: pick the team to start its countdown
 * and minute, and Freeze it as a penalty (the clock keeps running). The others have one Start for
 * everyone. All have Pause/Resume, Restart (fresh countdown) and Stop (the TV goes back to the rules).
 */
function TimerControls({ state, act, clockOffset, gameId }: { state: XmasState; act: Act; clockOffset: number; gameId: number }) {
  const game = state.games.find(g => g.id === gameId)
  const config = game ? GAME_INFO[game.slug]?.timer : undefined
  const seconds = config?.seconds
  const timer = state.timer
  const ticking = !!timer?.startedAt && !timer.pausedAt
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!ticking) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [ticking])
  if (!config || !seconds) return null

  const team = state.teams.find(t => t.id === timer?.teamId)
  const serverNow = now + clockOffset
  const elapsed = timerElapsed(timer, serverNow)
  const running = elapsed !== null && elapsed < seconds * 1000
  const frozen = Math.ceil(freezeLeft(timer, serverNow) / 1000)
  const paused = !!timer?.pausedAt
  const who = team?.name ?? 'Clock'
  const status = elapsed === null ? (config.perTeam ? `Timer: pick the team that goes first (${seconds} s each)` : `Timer: ${seconds} s, ready when you are`)
    : !running ? `${who}: time’s up`
    : `${who}: ${elapsed < 0 ? 'get ready…' : `${Math.ceil((seconds * 1000 - elapsed) / 1000)} s left`}`
      + `${paused ? ' · ⏸ paused' : ''}${frozen > 0 ? ` · ❄️ frozen ${frozen} s` : timer?.freezeFrom && (timer.pausedAt ?? serverNow) < timer.freezeFrom ? ' · ❄️ freeze starting…' : ''}`
  const ordered = [...state.teams].sort((a, b) => a.id - b.id)

  return (
    <div className="mb-3 rounded-xl bg-white/5 p-2 ring-1 ring-white/10">
      <p className="mb-2 text-sm text-amber-200">⏱️ {status}</p>
      {config.perTeam ? <div className="flex flex-wrap gap-2">
        {ordered.map(t => (
          <button
            key={t.id}
            onClick={() => {
              if (running && t.id !== team?.id && !confirm(`${team?.name}’s clock is still running. Start ${t.name} instead?`)) return
              if (t.id === team?.id && elapsed !== null) return
              void act({ action: 'timerStart', teamId: t.id })
            }}
            className={`${btn} text-white`}
            style={{ background: t.id === team?.id ? t.color : `${t.color}55` }}
            title={t.id === team?.id && elapsed !== null ? 'Already up: use Restart to start again' : `Start ${t.name}’s minute`}
          >
            ▶ {t.name}
          </button>
        ))}
      </div> : elapsed === null && (
        <button onClick={() => act({ action: 'timerStart', teamId: null })} className={btnPrimary}>▶ Start the clock</button>
      )}
      {elapsed !== null && (
        <div className="mt-2 flex flex-wrap gap-2">
          {running && (paused
            ? <button onClick={() => act({ action: 'timerResume' })} className={`${btn} bg-green-600 hover:bg-green-500`}>▶ Resume</button>
            : <button onClick={() => act({ action: 'timerPause' })} className={btnQuiet}>⏸ Pause</button>)}
          {running && config.freeze && (
            <button
              onClick={() => act({ action: 'timerFreeze' })}
              disabled={paused || elapsed < 0}
              className={`${btn} bg-sky-600 hover:bg-sky-500`}
              title="Second hand used: the team freezes for 7 seconds, the clock keeps running. Press again to add 7 more."
            >
              ❄️ Freeze 7 s
            </button>
          )}
          <button
            onClick={() => { if (!running || confirm(`Restart ${team ? `${team.name}’s` : 'the'} clock from the beginning?`)) void act({ action: 'timerStart', teamId: team?.id ?? null }) }}
            className={btnQuiet}
          >
            ↺ Restart
          </button>
          <button
            onClick={() => act({ action: 'timerStop' })}
            className={team ? `${btn} bg-amber-500 text-slate-950 hover:bg-amber-400` : btnQuiet}
            title={team ? `${team.name} finished: save their time and show it on the TV` : 'Stop the clock'}
          >
            {team ? `■ Stop & save ${team.name}’s time` : '■ Stop'}
          </button>
        </div>
      )}
      {config.perTeam && game && game.times.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2 text-sm">
          {ordered.filter(t => game.times.some(x => x.teamId === t.id)).map(t => (
            <li key={t.id} className="flex items-center gap-1.5 rounded-lg px-2 py-1" style={{ background: `${t.color}44` }}>
              <span className="font-medium">{t.name}</span>
              <span className="tabular-nums">{formatTime(game.times.find(x => x.teamId === t.id)!.ms)}</span>
              <button
                onClick={() => { if (confirm(`Clear ${t.name}’s time?`)) void act({ action: 'clearTime', gameId: game.id, teamId: t.id }) }}
                className="ml-1 text-slate-300 hover:text-white"
                aria-label={`Clear ${t.name}’s time`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Arrow keys, Space, PageUp/PageDown → next/previous, except while focus is in a form field. */
function useKeyNav(handlers: { goNext: () => void; goPrev: () => void }) {
  const ref = useRef(handlers)
  useEffect(() => { ref.current = handlers })
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault()
        ref.current.goNext()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        ref.current.goPrev()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

function ResetCard({ act }: { act: Act }) {
  return (
    <Card title="Start over">
      <p className="mb-3 text-sm text-slate-400">
        Removes every player, team and score. Use it after the rehearsal, not on the day.
        {process.env.NODE_ENV !== 'production' && ' (Local only: the 10 mock players are added back.)'}
      </p>
      <button
        className={`${btn} bg-red-950 text-red-200 ring-1 ring-red-800 hover:bg-red-900`}
        onClick={() => { if (confirm('Delete ALL players, teams and scores?') && confirm('Really? This cannot be undone.')) act({ action: 'reset' }) }}
      >
        Reset everything
      </button>
    </Card>
  )
}
