'use client'

import { useSyncExternalStore } from 'react'
import { useTheme } from 'next-themes'
import { Monitor, Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'

const MODES = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const

type Mode = (typeof MODES)[number]['value']

const noop = () => () => {}

/**
 * Light / System / Dark, always in the top bar. On desktop the three sit side by side; on a phone,
 * where the header also carries the league name, one button cycles through them.
 */
export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  // The chosen theme lives in localStorage, so the server can't know it: render a neutral
  // placeholder until we're in the browser, instead of a mismatched icon.
  const mounted = useSyncExternalStore(noop, () => true, () => false)
  const current: Mode = mounted && (theme === 'light' || theme === 'dark') ? theme : 'system'
  const index = MODES.findIndex(m => m.value === current)
  const next = MODES[(index + 1) % MODES.length]
  const CurrentIcon = MODES[index].icon

  return (
    <>
      <div role="radiogroup" aria-label="Theme" className="hidden sm:flex items-center rounded-full bg-muted p-0.5">
        {MODES.map(({ value, label, icon: Icon }) => {
          const active = mounted && current === value
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={label}
              title={label}
              onClick={() => setTheme(value)}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer',
                active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          )
        })}
      </div>
      <button
        type="button"
        onClick={() => setTheme(next.value)}
        aria-label={`Theme: ${MODES[index].label}. Switch to ${next.label}`}
        title={`Theme: ${MODES[index].label}`}
        className="sm:hidden flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
      >
        <CurrentIcon className="h-5 w-5" />
      </button>
    </>
  )
}
