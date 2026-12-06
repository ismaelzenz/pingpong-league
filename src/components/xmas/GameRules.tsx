import { GAME_INFO } from '@/lib/xmas/gameInfo'

/** "How to play" for a game, sized for the TV or a phone. Renders nothing for an unknown game. */
export default function GameRules({ slug, variant }: { slug: string; variant: 'tv' | 'phone' }) {
  const info = GAME_INFO[slug]
  if (!info) return null

  if (variant === 'phone') {
    return (
      <div className="mt-3 text-left">
        <p className="text-sm text-slate-200">{info.summary}</p>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-300">
          {info.steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-slate-400">Who</dt><dd>{info.who}</dd>
          <dt className="text-slate-400">Time</dt><dd>{info.time}</dd>
          <dt className="text-slate-400">Win</dt><dd>{info.win}</dd>
          <dt className="text-slate-400">Points</dt><dd>{info.points}</dd>
        </dl>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[78vw] text-left">
      <p className="text-center text-[2.2vw] text-amber-100">{info.summary}</p>
      <div className="mt-[3vh] rounded-3xl bg-slate-950/50 px-[3vw] py-[3vh] ring-1 ring-white/15">
        <ol className="list-decimal space-y-[1.2vh] pl-[2.5vw] text-[1.9vw] leading-snug text-slate-100 marker:font-bold marker:text-amber-300">
          {info.steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
        <div className="mt-[3vh] grid grid-cols-3 gap-[1.5vw] text-[1.5vw]">
          {[['👥 Who', info.who], ['⏱️ Time', info.time], ['🏆 Win', info.win]].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-white/5 px-[1.2vw] py-[1.2vh]">
              <p className="text-[1.2vw] tracking-widest text-amber-300 uppercase">{k}</p>
              <p className="mt-[0.5vh] leading-snug">{v}</p>
            </div>
          ))}
        </div>
        <div className="mt-[1.5vw] rounded-2xl bg-amber-400/10 px-[1.2vw] py-[1.2vh] text-[1.5vw] ring-1 ring-amber-300/30">
          <p className="text-[1.2vw] tracking-widest text-amber-300 uppercase">⭐ Points</p>
          <p className="mt-[0.5vh] leading-snug">{info.points}</p>
        </div>
      </div>
    </div>
  )
}
