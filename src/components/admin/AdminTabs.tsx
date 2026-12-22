import TabLinks from '@/components/common/TabLinks'

export const ADMIN_TABS = [
  { id: 'season', label: 'Season' },
  { id: 'players', label: 'Players' },
  { id: 'tools', label: 'Tools' },
] as const

export type AdminTab = (typeof ADMIN_TABS)[number]['id']

/** Reads `?tab=` — anything unknown or missing falls back to the Season tab. */
export function parseAdminTab(raw: string | string[] | undefined): AdminTab {
  const value = Array.isArray(raw) ? raw[0] : raw
  return ADMIN_TABS.find(x => x.id === value)?.id ?? 'season'
}

/**
 * Admin URL for a tab and (optionally) a managed tournament. The tab lives in the URL so it
 * survives a reload and can be shared; `t` keeps the selected tournament across tabs.
 */
export function adminHref(tab: AdminTab, tournamentId?: number | null): string {
  const params = new URLSearchParams({ tab })
  if (tournamentId != null) params.set('t', String(tournamentId))
  return `/admin?${params.toString()}`
}

/** The admin page's section switcher. */
export default function AdminTabs({ active, tournamentId }: { active: AdminTab; tournamentId?: number | null }) {
  return (
    <TabLinks
      label="Admin sections"
      tabs={ADMIN_TABS.map(tab => ({ href: adminHref(tab.id, tournamentId), label: tab.label, active: active === tab.id }))}
    />
  )
}
