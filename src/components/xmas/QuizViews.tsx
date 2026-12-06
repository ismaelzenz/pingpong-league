'use client'

import { useEffect, useRef, useState } from 'react'
import { postJson, useCountdown, useElapsedMs } from './useXmasState'
import GameRules from './GameRules'
import FitToScreen from './FitToScreen'
import { placeOf } from '@/lib/xmas/scoring'
import { countdownStep, gameMeta, pointsForPlace, type XmasQuiz, type XmasState, type XmasTeam } from '@/lib/xmas/types'

// Kahoot-style answer tiles: colour + shape, so they're tellable apart from across the room.
const OPTION_STYLES = [
  { bg: '#dc2626', shape: '▲' },
  { bg: '#2563eb', shape: '◆' },
  { bg: '#d97706', shape: '●' },
  { bg: '#16a34a', shape: '■' },
]

const money = (quiz: XmasQuiz, v: string | number) => `${quiz.currency ?? ''}${Number(v).toFixed(2)}`
const teamById = (state: XmasState, id: number | null) => state.teams.find(t => t.id === id)
const eligibleOf = (quiz: XmasQuiz, teamId: number) => quiz.eligible.find(e => e.teamId === teamId)?.count ?? 0
const answeredOf = (quiz: XmasQuiz, teamId: number) => quiz.answers.filter(a => a.teamId === teamId).length

/**
 * Leaderboard points a team gets from this round's totals: 5 / 3 / 1 by place (ties share), or in
 * the tie-breaker +1 for the winner only.
 */
function leaderboardGain(quiz: XmasQuiz, points: number) {
  // Nothing scored, nothing gained: a team on 0 round points gets 0, whatever its place.
  if (points <= 0) return 0
  const place = roundPlace(quiz, points)
  if (quiz.contenders) return place === 1 ? 1 : 0
  return pointsForPlace(place)
}

/** "Question 3 of 6", "Tray 1 of 2", "Product 2 of 5": where we are in the round. */
const position = (quiz: XmasQuiz) =>
  `${quiz.kind === 'memory' ? 'Tray' : quiz.kind === 'price' ? 'Product' : 'Question'} ${quiz.index! + 1} of ${quiz.total}`

/** A team's place in this round (ties share; the next team takes the very next place). */
const roundPlace = (quiz: XmasQuiz, points: number) => placeOf(points, quiz.roundTotals.map(r => r.points))

/** Teams taking part in this quiz: all of them, or just the tied ones in the tie-breaker. */
const playingTeams = (state: XmasState, quiz: XmasQuiz) =>
  quiz.contenders ? state.teams.filter(t => quiz.contenders!.includes(t.id)) : state.teams

type Step = 'lead' | number

/** The synchronised 3-2-1 before the question appears, or null once it's open. */
function readyIn(quiz: XmasQuiz, elapsedMs: number): Step | null {
  return quiz.stage === 'question' && quiz.startedAt !== null ? countdownStep(-elapsedMs) : null
}

/** The countdown to the automatic reveal (everyone has answered), or null if none is coming. */
function revealIn(quiz: XmasQuiz, sinceRevealMs: number): Step | null {
  return quiz.stage === 'question' && quiz.revealAt !== null ? countdownStep(-sinceRevealMs) : null
}

/** A countdown number, or "Ready?" during the lead-in before the 5. */
export function CountNumber({ n, className }: { n: Step; className: string }) {
  return n === 'lead'
    ? <p key="lead" className={`${className} animate-in fade-in`} style={{ fontSize: '0.45em' }}>Ready?</p>
    : <p key={n} className={`${className} animate-in tabular-nums zoom-in-50 fade-in`}>{n}</p>
}

function ReadyTV({ n, label, caption = 'Get ready…' }: { n: Step; label: string; caption?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <p className="text-[2.2vw] tracking-[0.3em] text-amber-300 uppercase">{label}</p>
      <div className="mt-[2vh] flex h-[22vw] items-center text-[22vw]">
        <CountNumber n={n} className="leading-none font-extrabold" />
      </div>
      <p className="mt-[2vh] text-[2vw] text-slate-300">{caption}</p>
    </div>
  )
}

/** Points for display: whole numbers as they are, anything else to 2 decimals (scores are exact). */
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
/** "1 pt", "0 pts", "7.52 pts". */
const pts = (n: number) => `${fmt(n)} ${n === 1 ? 'pt' : 'pts'}`

/** Best guess for a team that isn't over the price (what counts in Guess the price). */
function bestGuess(quiz: XmasQuiz, teamId: number): { guess: number; over: boolean } | null {
  const guesses = quiz.answers.filter(a => a.teamId === teamId && a.answer !== null).map(a => Number(a.answer))
  if (!guesses.length || quiz.correct === null) return null
  const valid = guesses.filter(g => g <= Number(quiz.correct) + 1e-9)
  return valid.length ? { guess: Math.max(...valid), over: false } : { guess: Math.min(...guesses), over: true }
}

// ─── TV ──────────────────────────────────────────────────────────────────────

export function QuizTV({ state, quiz, clockOffset, emoji, name, slug }: {
  state: XmasState; quiz: XmasQuiz; clockOffset: number; emoji: string; name: string; slug: string
}) {
  const left = useCountdown(quiz.startedAt, quiz.seconds, clockOffset, quiz.stage === 'question')
  const elapsed = useElapsedMs(quiz.startedAt, clockOffset, quiz.stage === 'question')
  const sinceReveal = useElapsedMs(quiz.revealAt, clockOffset, quiz.stage === 'question' && quiz.revealAt !== null)

  if (quiz.stage === 'intro') {
    const gameNo = state.games.findIndex(g => g.id === quiz.gameId) + 1
    return (
      <FitToScreen className="items-center text-center">
        <p className="text-[1.6vw] tracking-[0.3em] text-amber-300 uppercase">
          {quiz.contenders
            ? `Sudden death · ${playingTeams(state, quiz).map(t => t.name).join(' vs ')}`
            : `Game ${gameNo} of ${state.games.length} · ${quiz.total} ${quiz.kind === 'memory' ? 'trays' : quiz.kind === 'price' ? 'products' : 'questions'}`}
        </p>
        <h1 className="mt-[2vh] flex items-center justify-center gap-[2vw] text-[5vw] leading-none font-extrabold tracking-tight">
          <span className="text-[7vw]">{emoji}</span>{name}
        </h1>
        <div className="mt-[3vh] w-full"><GameRules slug={slug} variant="tv" /></div>
        <p className="mt-[4vh] text-[1.8vw] text-slate-300">Get your phones ready 📱</p>
      </FitToScreen>
    )
  }

  if (quiz.stage === 'summary') {
    const rows = [...quiz.roundTotals].sort((a, b) => b.points - a.points)
    return (
      <FitToScreen className="items-center">
        <p className="text-[2vw] tracking-[0.3em] text-amber-300 uppercase">{emoji} {name} · round results</p>
        <ol className="mt-[5vh] w-full max-w-[60vw] space-y-[2vh]">
          {rows.map(r => {
            const t = teamById(state, r.teamId)
            return t && (
              <li key={r.teamId} className="flex items-center gap-[2vw] rounded-2xl px-[2vw] py-[2vh] text-[3vw] font-bold" style={{ background: `${t.color}aa` }}>
                <span className="w-[4vw] text-white/70">{roundPlace(quiz, r.points)}</span>
                <span className="flex-1">{t.name}</span>
                <span className="text-[2.2vw] font-semibold text-white/75 tabular-nums">{pts(r.points)}</span>
                <span className="text-[2.2vw] text-white/60">→</span>
                <span className="min-w-[8vw] rounded-xl bg-amber-400 px-[1vw] text-center text-slate-950 tabular-nums">+{leaderboardGain(quiz, r.points)}</span>
              </li>
            )
          })}
        </ol>
        <p className="mt-[4vh] text-[1.6vw] text-slate-300">
          {quiz.contenders
            ? <>The winner gets <b>+1</b> on the leaderboard and breaks the tie</>
            : <>Round points decide the places · leaderboard gets <b>5</b> for 1st, <b>3</b> for 2nd, <b>1</b> for 3rd</>}
        </p>
      </FitToScreen>
    )
  }

  const ready = readyIn(quiz, elapsed)
  if (ready !== null) {
    return <ReadyTV n={ready} label={`${emoji} ${position(quiz)}`} />
  }
  const revealing = revealIn(quiz, sinceReveal)
  if (revealing !== null) {
    return <ReadyTV n={revealing} label={`${emoji} ${position(quiz)} · all answers in!`} caption="Here comes the answer…" />
  }

  if (quiz.kind === 'memory') return <MemoryTV state={state} quiz={quiz} clockOffset={clockOffset} emoji={emoji} />

  // question or reveal
  const q = quiz.question!
  const revealed = quiz.stage === 'reveal'

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between text-[1.8vw]">
        <span className="tracking-[0.2em] text-amber-300 uppercase">{emoji} {position(quiz)}</span>
        {left !== null && (
          <span className={`flex size-[7vw] items-center justify-center rounded-full text-[3.4vw] font-extrabold tabular-nums ring-4 ${left <= 5 ? 'animate-pulse bg-red-600 ring-red-300' : 'bg-white/10 ring-white/30'}`}>
            {left}
          </span>
        )}
        {revealed && <span className="text-[2vw] font-bold text-amber-300">Answer!</span>}
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-[3vh] text-center">
        {q.image && (
          // eslint-disable-next-line @next/next/no-img-element -- local files in /public, any size
          <img src={q.image} alt="" onError={hideImage} className="max-h-[38vh] max-w-[60vw] rounded-2xl bg-white object-contain p-[1vw] shadow-2xl" />
        )}
        {q.category && <CategoryBadge category={q.category} size="tv" />}
        <p className={quiz.kind === 'choice' ? 'text-[9vw] leading-none' : 'text-[4.5vw] leading-tight font-bold'}>{q.prompt}</p>
        {quiz.kind === 'price' && revealed && (
          <p className="text-[6vw] font-extrabold text-amber-300 tabular-nums">{money(quiz, quiz.correct!)}</p>
        )}
      </div>

      {quiz.kind === 'choice' && q.options && (
        <div className="grid grid-cols-2 gap-[1.5vw]">
          {q.options.map((opt, i) => {
            const isRight = revealed && String(i) === quiz.correct
            const pickers = revealed ? quiz.answers.filter(a => a.answer === String(i)) : []
            return (
              <div
                key={i}
                className={`flex items-center gap-[1.5vw] rounded-2xl px-[2vw] py-[2.5vh] text-[2.6vw] font-bold transition-opacity ${revealed && !isRight ? 'opacity-35' : ''} ${isRight ? 'ring-8 ring-white' : ''}`}
                style={{ background: OPTION_STYLES[i % 4].bg }}
              >
                <span className="text-[2vw]">{OPTION_STYLES[i % 4].shape}</span>
                <span className="flex-1">{opt}</span>
                {revealed && <span className="rounded-full bg-black/30 px-[1vw] text-[1.6vw] tabular-nums">{pickers.length}</span>}
              </div>
            )
          })}
        </div>
      )}

      <div className="mt-[3vh] flex flex-wrap justify-center gap-[1.5vw]">
        {playingTeams(state, quiz).map(t => {
          const pts = quiz.questionPoints.find(p => p.teamId === t.id)?.points
          const best = revealed && quiz.kind === 'price' ? bestGuess(quiz, t.id) : null
          const n = eligibleOf(quiz, t.id)
          const done = answeredOf(quiz, t.id)
          return (
            <TeamChip key={t.id} team={t}>
              {revealed ? (
                <>
                  {quiz.kind === 'price' && (
                    <span className="text-white/80">{best ? `${money(quiz, best.guess)}${best.over ? ' · over!' : ''}` : 'no guess'} · </span>
                  )}
                  <span className="font-extrabold">+{fmt(pts ?? 0)}</span>
                </>
              ) : (
                <span className={done >= n && n > 0 ? '' : 'text-white/70'}>
                  {done >= n && n > 0 ? '✓ all in' : `${done} / ${n} answered`}
                </span>
              )}
            </TeamChip>
          )
        })}
      </div>
    </div>
  )
}

function TeamChip({ team, children }: { team: XmasTeam; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl px-[1.6vw] py-[1.2vh] text-[1.7vw] ring-1 ring-white/15" style={{ background: `${team.color}88` }}>
      <span className="font-semibold">{team.name}</span> <span className="ml-[0.5vw]">{children}</span>
    </div>
  )
}

// ─── Phone ───────────────────────────────────────────────────────────────────

export function QuizPhone({ state, quiz, clockOffset, refresh }: {
  state: XmasState; quiz: XmasQuiz; clockOffset: number; refresh: () => void
}) {
  const me = state.me!
  const team = teamById(state, me.teamId)
  const isHost = state.hostPlayerId === me.id
  const left = useCountdown(quiz.startedAt, quiz.seconds, clockOffset, quiz.stage === 'question')
  const elapsed = useElapsedMs(quiz.startedAt, clockOffset, quiz.stage === 'question')
  const sinceReveal = useElapsedMs(quiz.revealAt, clockOffset, quiz.stage === 'question' && quiz.revealAt !== null)
  const mine = quiz.answers.find(a => a.playerId === me.id)
  const roundPts = team ? quiz.roundTotals.find(r => r.teamId === team.id)?.points ?? 0 : 0
  const teamPts = team ? quiz.questionPoints.find(p => p.teamId === team.id)?.points ?? 0 : 0
  const meta = gameMeta(state, quiz.gameId)

  if (!team) return <Panel><p className="text-lg">You’re not in a team, so just watch the TV this round 🍿</p></Panel>

  if (quiz.contenders && !quiz.contenders.includes(team.id)) {
    return (
      <Panel>
        <p className="text-5xl">⚡🍿</p>
        <p className="mt-2 text-xl font-bold">Tie-breaker!</p>
        <p className="mt-2 text-slate-300">Only {playingTeams(state, quiz).map(t => t.name).join(' and ')} play this one. Enjoy the show on the TV.</p>
      </Panel>
    )
  }

  if (quiz.stage === 'summary') {
    const place = roundPlace(quiz, roundPts)
    return (
      <Panel>
        <p className="text-sm tracking-widest text-amber-300 uppercase">Round over</p>
        <p className="mt-2 text-4xl font-extrabold tabular-nums">{pts(roundPts)}</p>
        <p className="mt-1 text-slate-300">
          {roundPts > 0
            ? `${team.name} came ${place === 1 ? '1st 🏆' : place === 2 ? '2nd' : place === 3 ? '3rd' : `${place}th`} this round`
            : `No points for ${team.name} this round`}
        </p>
        <p className="mt-3 inline-block rounded-full bg-amber-400 px-4 py-1 font-bold text-slate-950">+{leaderboardGain(quiz, roundPts)} on the leaderboard</p>
      </Panel>
    )
  }

  if (isHost) {
    return (
      <Panel>
        <p className="text-5xl">🎅</p>
        <p className="mt-2 text-xl font-bold">You’re hosting this round</p>
        <p className="mt-2 text-slate-300">You know the answers, so you sit this one out. Your team isn’t penalised.</p>
        {quiz.stage === 'reveal' && <p className="mt-4 text-sm text-slate-300">{team.name}: +{fmt(teamPts)} · round so far {fmt(roundPts)}</p>}
      </Panel>
    )
  }

  if (quiz.stage === 'intro') {
    return (
      <Panel>
        <p className="text-4xl">{meta?.emoji}</p>
        <p className="mt-1 text-2xl font-bold">Get ready: {meta?.name}</p>
        {meta && <GameRules slug={meta.slug} variant="phone" />}
      </Panel>
    )
  }

  const ready = readyIn(quiz, elapsed)
  if (ready !== null) {
    return (
      <Panel>
        <p className="text-sm tracking-widest text-amber-300 uppercase">{position(quiz)}</p>
        <div className="my-4 flex h-24 items-center justify-center text-8xl"><CountNumber n={ready} className="leading-none font-extrabold" /></div>
        <p className="text-slate-300">{quiz.kind === 'memory' ? 'Eyes on the TV!' : 'Get ready…'}</p>
      </Panel>
    )
  }

  const revealing = revealIn(quiz, sinceReveal)
  if (revealing !== null) {
    return (
      <Panel>
        <p className="text-sm tracking-widest text-amber-300 uppercase">All answers in!</p>
        <div className="my-4 flex h-24 items-center justify-center text-8xl"><CountNumber n={revealing} className="leading-none font-extrabold" /></div>
        <p className="text-slate-300">Here comes the answer…</p>
      </Panel>
    )
  }

  if (quiz.kind === 'memory') {
    return <MemoryPhone key={quiz.question?.id} state={state} quiz={quiz} clockOffset={clockOffset} refresh={refresh} team={team} />
  }

  const teammatesLine = `${answeredOf(quiz, team.id)} of ${eligibleOf(quiz, team.id)} on ${team.name} answered`
  const header = (
    <div className="mb-4 flex items-center justify-between text-sm text-slate-300">
      <span>{position(quiz)}</span>
      {left !== null && <span className={`text-2xl font-bold tabular-nums ${left <= 5 ? 'text-red-400' : 'text-white'}`}>{left}s</span>}
    </div>
  )

  if (quiz.stage === 'reveal') {
    if (quiz.kind === 'choice') {
      const myPts = mine?.points ?? 0
      return (
        <Panel tone={myPts > 0 ? 'good' : 'bad'}>
          {header}
          <p className="text-5xl">{myPts > 0 ? '🎉' : mine ? '😬' : '⌛'}</p>
          <p className="mt-2 text-2xl font-bold">{myPts > 0 ? `You got +${fmt(myPts)}` : mine ? 'Not this time' : 'No answer'}</p>
          <p className="mt-2 text-slate-200">Answer: <b>{quiz.question?.options?.[Number(quiz.correct)]}</b></p>
          <p className="mt-4 text-sm text-slate-300">{team.name}: +{fmt(teamPts)} this question · {fmt(roundPts)} this round</p>
        </Panel>
      )
    }
    const best = bestGuess(quiz, team.id)
    return (
      <Panel tone={teamPts > 0 ? 'good' : 'bad'}>
        {header}
        <p className="text-5xl">{teamPts > 0 ? '🎉' : '😬'}</p>
        <p className="mt-2 text-2xl font-bold">{teamPts > 0 ? `${team.name} +${teamPts}` : 'No points this time'}</p>
        <p className="mt-2 text-slate-200">Price: <b>{money(quiz, quiz.correct!)}</b></p>
        <p className="mt-1 text-sm text-slate-300">
          {mine ? <>You said {money(quiz, mine.answer!)}{Number(mine.answer) > Number(quiz.correct) ? ' (over!)' : ''}</> : 'You didn’t guess'}
          {best && !best.over && <> · team’s best {money(quiz, best.guess)}</>}
        </p>
        <p className="mt-4 text-sm text-slate-300">{team.name}: {fmt(roundPts)} this round</p>
      </Panel>
    )
  }

  // Open question
  if (mine) {
    const shown = quiz.kind === 'choice' ? quiz.question?.options?.[Number(mine.answer)] : money(quiz, mine.answer!)
    return (
      <Panel>
        {header}
        <p className="text-sm tracking-widest text-amber-300 uppercase">Locked in</p>
        <p className="mt-2 text-3xl font-bold">{shown}</p>
        <p className="mt-2 text-slate-300">in {(mine.elapsedMs / 1000).toFixed(1)}s</p>
        <p className="mt-4 text-sm text-slate-400">{teammatesLine}</p>
      </Panel>
    )
  }

  // A typed price that wasn't sent yet still gets locked in, so the pad stays mounted at time's up.
  if (quiz.kind === 'price') {
    return <PricePad key={quiz.question?.id} quiz={quiz} onDone={refresh} header={header} timeUp={left === 0} footer={teammatesLine} />
  }

  if (left === 0) return <Panel>{header}<p className="text-2xl font-bold">Time’s up! ⏰</p></Panel>

  return (
    <div>
      {header}
      <ChoicePad quiz={quiz} onDone={refresh} />
      <p className="mt-3 text-center text-xs text-slate-400">{teammatesLine} · your first answer is final</p>
    </div>
  )
}

/** A product photo that's missing just disappears instead of showing a broken image. */
const hideImage = (e: React.SyntheticEvent<HTMLImageElement>) => { e.currentTarget.style.display = 'none' }

/** "🎬 Film" / "🎵 Song" above an emoji question. */
function CategoryBadge({ category, size }: { category: 'film' | 'song'; size: 'tv' | 'phone' }) {
  const label = category === 'film' ? '🎬 Film' : '🎵 Song'
  const tone = category === 'film' ? 'bg-sky-500/20 text-sky-200 ring-sky-300/50' : 'bg-pink-500/20 text-pink-200 ring-pink-300/50'
  const sizing = size === 'tv' ? 'px-[2vw] py-[0.8vh] text-[2.6vw] ring-2' : 'px-4 py-1 text-base ring-1'
  return <span className={`inline-block rounded-full font-bold tracking-wide uppercase ${tone} ${sizing}`}>{label}</span>
}

function ChoicePad({ quiz, onDone }: { quiz: XmasQuiz; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function pick(i: number) {
    setBusy(true)
    const err = await postJson('/api/xmas/answer', { questionId: quiz.question!.id, answer: i })
    setError(err)
    setBusy(false)
    onDone()
  }
  const category = quiz.question!.category
  return (
    <>
      {category && <div className="mb-3 text-center"><CategoryBadge category={category} size="phone" /></div>}
      <div className="grid grid-cols-1 gap-3">
        {quiz.question!.options!.map((opt, i) => (
          <button
            key={i}
            disabled={busy}
            onClick={() => pick(i)}
            className="flex min-h-16 items-center gap-3 rounded-2xl px-4 py-3 text-left text-lg font-bold shadow-lg transition active:scale-[0.98] disabled:opacity-60"
            style={{ background: OPTION_STYLES[i % 4].bg }}
          >
            <span className="text-xl">{OPTION_STYLES[i % 4].shape}</span>{opt}
          </button>
        ))}
      </div>
      {error && <p className="mt-3 text-center text-red-300">{error}</p>}
    </>
  )
}

function PricePad({ quiz, onDone, header, timeUp, footer }: {
  quiz: XmasQuiz; onDone: () => void; header: React.ReactNode; timeUp: boolean; footer: string
}) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function send() {
    setBusy(true)
    const err = await postJson('/api/xmas/answer', { questionId: quiz.question!.id, answer: value })
    setError(err)
    setBusy(false)
    onDone()
  }

  // Time's up with a guess typed but not sent: lock it in automatically (once).
  const autoSent = useRef(false)
  useEffect(() => {
    if (!timeUp || busy || !value.trim() || autoSent.current) return
    autoSent.current = true
    send()
  })

  if (timeUp) {
    return (
      <Panel>
        {header}
        <p className="text-2xl font-bold">Time’s up! ⏰</p>
        {value.trim() && !error && <p className="mt-2 text-slate-300">Locking in {quiz.currency}{value.trim()}…</p>}
        {error && <p className="mt-2 text-red-300">{error}</p>}
      </Panel>
    )
  }

  return (
    <div>
      {header}
      <form onSubmit={e => { e.preventDefault(); send() }} className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
        {quiz.question!.image && (
          // eslint-disable-next-line @next/next/no-img-element -- local files in /public, any size
          <img src={quiz.question!.image} alt="" onError={hideImage} className="mx-auto mb-3 max-h-40 rounded-xl bg-white object-contain p-2" />
        )}
        <p className="mb-3 text-lg font-semibold">{quiz.question!.prompt}</p>
        <div className="flex items-center gap-2">
          <span className="text-2xl font-bold">{quiz.currency}</span>
          <input
            inputMode="decimal"
            value={value}
            onChange={e => setValue(e.target.value)}
            placeholder="0.00"
            autoFocus
            className="h-14 min-w-0 flex-1 rounded-xl bg-slate-950/60 px-4 text-2xl tabular-nums ring-1 ring-white/15 outline-none focus:ring-2 focus:ring-amber-400"
          />
        </div>
        <button disabled={busy || !value.trim()} className="mt-3 h-12 w-full rounded-xl bg-red-600 text-lg font-semibold hover:bg-red-500 disabled:opacity-50">
          {busy ? 'Sending…' : 'Lock it in'}
        </button>
        <p className="mt-2 text-xs text-slate-400">Don’t go over!</p>
        {error && <p className="mt-2 text-red-300">{error}</p>}
      </form>
      <p className="mt-3 text-center text-xs text-slate-400">{footer} · your first answer is final</p>
    </div>
  )
}

// ─── Memory tray ─────────────────────────────────────────────────────────────

const parsePicks = (raw: string | null): number[] => {
  try {
    const v = JSON.parse(raw ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** Which phase a memory tray is in, from the time since it opened. */
function useMemoryPhase(quiz: XmasQuiz, clockOffset: number) {
  const elapsed = useElapsedMs(quiz.startedAt, clockOffset, quiz.stage === 'question')
  const studyMs = (quiz.studySeconds ?? 0) * 1000
  const studying = quiz.stage === 'question' && elapsed < studyMs
  const left = quiz.stage !== 'question' ? null
    : Math.max(0, Math.ceil(((studying ? studyMs : quiz.seconds * 1000) - elapsed) / 1000))
  return { studying, left }
}

/** The tray itself: emojis laid out on a red cloth in a wooden frame. */
function TrayGrid({ items, badge }: { items: { emoji: string; name: string }[]; badge?: (idx: number) => React.ReactNode }) {
  const cols = items.length <= 12 ? 6 : 8
  return (
    <div
      className="mx-auto grid w-full max-w-[86vw] gap-[1.2vw] rounded-[2vw] border-[0.9vw] border-amber-900 p-[2vw] shadow-2xl"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        background: 'radial-gradient(ellipse at center, #b91c1c 0%, #7f1d1d 75%), #7f1d1d',
        boxShadow: 'inset 0 0 4vw rgb(0 0 0 / 0.45), 0 2vw 4vw rgb(0 0 0 / 0.5)',
      }}
    >
      {items.map((it, idx) => (
        <div key={idx} className="flex flex-col items-center justify-center rounded-2xl py-[1vh]">
          <span className="text-[6vw] leading-none drop-shadow-lg">{it.emoji}</span>
          {badge?.(idx)}
        </div>
      ))}
    </div>
  )
}

function MemoryTV({ state, quiz, clockOffset, emoji }: { state: XmasState; quiz: XmasQuiz; clockOffset: number; emoji: string }) {
  const { studying, left } = useMemoryPhase(quiz, clockOffset)
  const q = quiz.question!
  const revealed = quiz.stage === 'reveal'

  const header = (
    <div className="mb-[3vh] flex items-center justify-between text-[1.8vw]">
      <span className="tracking-[0.2em] text-amber-300 uppercase">{emoji} {position(quiz)}</span>
      <span className="text-[2.4vw] font-bold">{revealed ? 'Here’s what was on it!' : studying ? 'Memorise!' : 'What was on the tray?'}</span>
      {left !== null && (
        <span className={`flex size-[7vw] items-center justify-center rounded-full text-[3.4vw] font-extrabold tabular-nums ring-4 ${left <= 5 ? 'animate-pulse bg-red-600 ring-red-300' : 'bg-white/10 ring-white/30'}`}>
          {left}
        </span>
      )}
    </div>
  )

  const chips = (
    <div className="mt-[3vh] flex flex-wrap justify-center gap-[1.5vw]">
      {playingTeams(state, quiz).map(t => {
        const n = eligibleOf(quiz, t.id)
        const done = answeredOf(quiz, t.id)
        const pts = quiz.questionPoints.find(p => p.teamId === t.id)?.points ?? 0
        return (
          <TeamChip key={t.id} team={t}>
            {revealed ? <span className="font-extrabold">+{fmt(pts)}</span>
              : studying ? <span className="text-white/70">👀</span>
              : <span>{done >= n && n > 0 ? '✓ all in' : `${done} / ${n} answered`}</span>}
          </TeamChip>
        )
      })}
    </div>
  )

  if (revealed && q.tray && q.pool) {
    const pool = q.pool
    const onTray = new Set(parsePicks(quiz.correct))
    const picks = quiz.answers.map(a => parsePicks(a.answer))
    const countFor = (poolIdx: number) => picks.filter(p => p.includes(poolIdx)).length
    const poolIdxOf = (it: { emoji: string; name: string }) => pool.findIndex(p => p.emoji === it.emoji && p.name === it.name)
    const fooled = pool
      .map((it, idx) => ({ it, idx, n: onTray.has(idx) ? 0 : countFor(idx) }))
      .filter(d => d.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 5)
    return (
      <div className="flex flex-1 flex-col">
        {header}
        <TrayGrid
          items={q.tray}
          badge={idx => (
            <span className="mt-[0.6vh] rounded-full bg-black/40 px-[0.8vw] text-[1.3vw] font-semibold tabular-nums">
              {countFor(poolIdxOf(q.tray![idx]))}/{picks.length}
            </span>
          )}
        />
        {fooled.length > 0 && (
          <p className="mt-[2.5vh] text-center text-[1.8vw] text-slate-200">
            Fooled by: {fooled.map(d => <span key={d.idx} className="mx-[0.6vw] whitespace-nowrap">{d.it.emoji} ×{d.n}</span>)}
          </p>
        )}
        {chips}
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col">
      {header}
      {studying ? (
        q.tray ? <TrayGrid items={q.tray} /> : <div className="flex-1" />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <p className="text-[10vw] leading-none">🙈</p>
          <p className="mt-[3vh] text-[4vw] font-extrabold">The tray is gone!</p>
          <p className="mt-[2vh] text-[2vw] text-slate-300">Tap everything you remember on your phone</p>
        </div>
      )}
      {chips}
    </div>
  )
}

function MemoryPhone({ state, quiz, clockOffset, refresh, team }: {
  state: XmasState; quiz: XmasQuiz; clockOffset: number; refresh: () => void; team: XmasTeam
}) {
  const me = state.me!
  const { studying, left } = useMemoryPhase(quiz, clockOffset)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const q = quiz.question!
  const mine = quiz.answers.find(a => a.playerId === me.id)
  const teammatesLine = `${answeredOf(quiz, team.id)} of ${eligibleOf(quiz, team.id)} on ${team.name} answered`
  const header = (
    <div className="mb-4 flex items-center justify-between text-sm text-slate-300">
      <span>{position(quiz)}</span>
      {left !== null && <span className={`text-2xl font-bold tabular-nums ${left <= 5 ? 'text-red-400' : 'text-white'}`}>{left}s</span>}
    </div>
  )

  async function submit() {
    setBusy(true)
    const err = await postJson('/api/xmas/answer', { questionId: q.id, answer: [...picked] })
    setError(err)
    setBusy(false)
    refresh()
  }

  // Time's up with items picked but not locked in: lock them in automatically (once per tray).
  const autoSent = useRef<string | null>(null)
  const timeUp = !studying && left === 0 && quiz.stage === 'question'
  useEffect(() => {
    if (!timeUp || mine || busy || picked.size === 0 || autoSent.current === q.id) return
    autoSent.current = q.id
    submit()
  })

  if (quiz.stage === 'reveal') {
    const onTray = new Set(parsePicks(quiz.correct))
    const mp = parsePicks(mine?.answer ?? null)
    const right = mp.filter(p => onTray.has(p)).length
    const teamPts = quiz.questionPoints.find(p => p.teamId === team.id)?.points ?? 0
    const roundPts = quiz.roundTotals.find(r => r.teamId === team.id)?.points ?? 0
    return (
      <Panel tone={(mine?.points ?? 0) > 0 ? 'good' : 'bad'}>
        {header}
        <p className="text-5xl">{(mine?.points ?? 0) > 0 ? '🧠' : mine ? '😬' : '⌛'}</p>
        <p className="mt-2 text-2xl font-bold">{mine ? `You got +${fmt(mine.points ?? 0)}` : 'No answer'}</p>
        {mine && <p className="mt-2 text-slate-200">✓ {right} right · ✗ {mp.length - right} wrong · {onTray.size - right} missed</p>}
        <p className="mt-4 text-sm text-slate-300">{team.name}: +{fmt(teamPts)} this tray · {fmt(roundPts)} this round</p>
      </Panel>
    )
  }

  if (studying) {
    return (
      <Panel>
        {header}
        <p className="text-6xl">👀</p>
        <p className="mt-3 text-2xl font-bold">Look at the TV!</p>
        <p className="mt-2 text-slate-300">Memorise everything on the tray. It disappears in {left}s.</p>
      </Panel>
    )
  }

  if (mine) {
    return (
      <Panel>
        {header}
        <p className="text-sm tracking-widest text-amber-300 uppercase">Locked in</p>
        <p className="mt-2 text-3xl font-bold">{parsePicks(mine.answer).length} items</p>
        <p className="mt-4 text-sm text-slate-400">{teammatesLine}</p>
      </Panel>
    )
  }

  if (left === 0) {
    const locking = picked.size > 0 && !error
    return (
      <Panel>
        {header}
        <p className="text-2xl font-bold">Time’s up! ⏰</p>
        {locking && <p className="mt-2 text-slate-300">Locking in your {picked.size} item{picked.size === 1 ? '' : 's'}…</p>}
        {error && <p className="mt-2 text-red-300">{error}</p>}
      </Panel>
    )
  }

  const toggle = (idx: number) => setPicked(prev => {
    const next = new Set(prev)
    if (next.has(idx)) next.delete(idx)
    else next.add(idx)
    return next
  })

  return (
    <div>
      {header}
      <p className="mb-3 text-center text-slate-200">Tap what was on the tray. Wrong picks cost a point!</p>
      <div className="grid grid-cols-4 gap-2">
        {(q.pool ?? []).map((it, idx) => {
          const on = picked.has(idx)
          return (
            <button
              key={idx}
              onClick={() => toggle(idx)}
              aria-pressed={on}
              className={`flex aspect-square flex-col items-center justify-center rounded-xl p-1 transition active:scale-95 ${on ? 'bg-amber-400 text-slate-950 ring-2 ring-white' : 'bg-white/10 ring-1 ring-white/15'}`}
            >
              <span className="text-3xl leading-none">{it.emoji}</span>
              <span className="mt-1 line-clamp-2 text-center text-[10px] leading-tight">{it.name}</span>
            </button>
          )
        })}
      </div>
      <button
        onClick={submit}
        disabled={busy || picked.size === 0}
        className="sticky bottom-3 mt-4 h-14 w-full rounded-xl bg-red-600 text-lg font-semibold shadow-xl hover:bg-red-500 disabled:opacity-50"
      >
        {busy ? 'Sending…' : picked.size ? `Lock in ${picked.size} item${picked.size === 1 ? '' : 's'}` : 'Tap items to pick them'}
      </button>
      <p className="mt-2 text-center text-xs text-slate-400">{teammatesLine} · you can only submit once</p>
      {error && <p className="mt-2 text-center text-red-300">{error}</p>}
    </div>
  )
}

function Panel({ children, tone }: { children: React.ReactNode; tone?: 'good' | 'bad' }) {
  const ring = tone === 'good' ? 'ring-green-400/60 bg-green-900/30' : tone === 'bad' ? 'ring-red-400/40 bg-red-950/30' : 'ring-white/10 bg-white/5'
  return <section className={`rounded-2xl p-5 text-center ring-1 ${ring}`}>{children}</section>
}
