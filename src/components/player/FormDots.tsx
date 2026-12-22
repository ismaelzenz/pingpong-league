import { cn } from '@/lib/utils'
import type { FormResult } from '@/lib/domain/standings'

const LABEL: Record<FormResult, string> = { W: 'Won', L: 'Lost', F: 'Forfeit' }

/** Classes for one result dot: green win, red loss, hollow red forfeit, each carrying its letter. */
export function resultDotClass(r: FormResult): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center rounded-full font-bold leading-none',
    r === 'W' && 'bg-green-500 text-white',
    r === 'L' && 'bg-red-500 text-white',
    r === 'F' && 'border border-red-500 text-red-500',
  )
}

/**
 * A player's recent results as lettered dots, oldest → newest. The letter (W/L/F) makes a run
 * readable at a glance. `dotClassName` sets the dot's size and its letter's size.
 */
export default function FormDots({ form, className, dotClassName = 'h-3.5 w-3.5 text-[8px]' }: { form: FormResult[]; className?: string; dotClassName?: string }) {
  if (form.length === 0) return null
  const summary = `Last ${form.length}: ${form.map(r => LABEL[r]).join(', ')}`
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} title={summary}>
      {form.map((r, i) => (
        <span key={i} aria-hidden className={cn(resultDotClass(r), dotClassName)}>{r}</span>
      ))}
      <span className="sr-only">{summary}</span>
    </span>
  )
}
