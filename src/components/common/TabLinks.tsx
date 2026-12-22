import Link from 'next/link'
import { cn } from '@/lib/utils'

export interface TabLink {
  href: string
  label: string
  active: boolean
}

/**
 * A segmented tab bar made of plain links. The selected tab lives in the URL (a search param), so it
 * survives a reload, can be shared, and works from a server component.
 */
export default function TabLinks({ tabs, label, className }: { tabs: TabLink[]; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={cn('inline-flex gap-1 rounded-lg border bg-muted p-1', className)}>
      {tabs.map(tab => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? 'page' : undefined}
          className={cn(
            'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            tab.active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
