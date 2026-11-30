'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/**
 * Play / Host switcher for the host, who is also a player. Client-side navigation, so flipping
 * between the two is instant. Only rendered for pong admins. The TV opens in its own tab, since
 * it normally lives on another screen.
 */
export default function HostTabs() {
  const path = usePathname()
  const tab = (href: string, label: string) => {
    const active = path === href
    return (
      <Link
        href={href}
        className={`flex-1 rounded-full px-4 py-1.5 text-center text-sm font-semibold transition ${active ? 'bg-amber-400 text-slate-950' : 'text-slate-200 hover:bg-white/10'}`}
        aria-current={active ? 'page' : undefined}
      >
        {label}
      </Link>
    )
  }
  return (
    <nav className="sticky top-2 z-20 mx-auto flex w-full max-w-xs items-center gap-1 rounded-full bg-slate-950/80 p-1 ring-1 ring-white/15 backdrop-blur">
      {tab('/xmas', '🎮 Play')}
      {tab('/xmas/host', '🎅 Host')}
      <a href="/xmas/screen" target="_blank" className="rounded-full px-3 py-1.5 text-sm text-slate-300 hover:bg-white/10">📺 TV ↗</a>
    </nav>
  )
}
