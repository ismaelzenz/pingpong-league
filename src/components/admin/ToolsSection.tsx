import Link from 'next/link'
import { ExternalLink, Gift, Monitor, Swords, TrendingUp } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { XMAS_ENABLED } from '@/lib/features'
import SectionCard from '@/components/common/SectionCard'
import ClearCacheButton from '@/components/admin/ClearCacheButton'

const outlineLink = cn(buttonVariants({ variant: 'outline' }), 'gap-2')

/** Tools tab: the TV boards, the daily tournament, the Christmas games and the cache. */
export default function ToolsSection() {
  return (
    <div className="space-y-6">
      {/* Office display — the public TV wall board. Opens in a new tab for the office screen. */}
      <SectionCard
        title="Office display" compact
        description={<>
          The public wall board — live standings, this week&apos;s games and the fun wall. Open it
          full-screen on the office TV. The ELO board shows the ELO ladder and everyone&apos;s rank by
          day over the last month.
        </>}
      >
        <div className="flex flex-wrap gap-2">
          <a href="/display" target="_blank" rel="noopener noreferrer" className={outlineLink}>
            <Monitor className="h-4 w-4" />
            Open office display
            <ExternalLink className="h-3.5 w-3.5 opacity-60" />
          </a>
          <a href="/display/elo/ranks" target="_blank" rel="noopener noreferrer" className={outlineLink}>
            <TrendingUp className="h-4 w-4" />
            Open ELO board
            <ExternalLink className="h-3.5 w-3.5 opacity-60" />
          </a>
        </div>
      </SectionCard>

      {/* Daily tournament — self-serve quick league/knockout, separate from the official season. */}
      <SectionCard
        title="Daily tournament" compact
        description={<>
          Spin up a quick one-off league or knockout (singles or doubles) with league members or
          guests — great for a lunch or after-work session. Runs in the browser, separate from the
          official season.
        </>}
      >
        <a href="/dailytournament" target="_blank" rel="noopener noreferrer" className={outlineLink}>
          <Swords className="h-4 w-4" />
          Open daily tournament
          <ExternalLink className="h-3.5 w-3.5 opacity-60" />
        </a>
      </SectionCard>

      {/* Christmas games — the one-day office event at /xmas, switched by XMAS_ENABLED. The host
          panel opens in this tab so it stays inside the installed app. */}
      <SectionCard
        title={XMAS_ENABLED ? 'Christmas games 🎄' : 'Christmas games'} compact
        description={<>
          Run the office Christmas games: teams, the TV slideshow and the quiz rounds. Players join
          at <span className="font-mono">/xmas</span> with just their name.
        </>}
      >
        {XMAS_ENABLED ? (
          <div className="flex flex-wrap gap-2">
            <Link href="/xmas/host" className={outlineLink}>
              <Gift className="h-4 w-4" />
              Open host panel
            </Link>
            <a href="/xmas/screen" target="_blank" rel="noopener noreferrer" className={outlineLink}>
              <Monitor className="h-4 w-4" />
              Open TV screen
              <ExternalLink className="h-3.5 w-3.5 opacity-60" />
            </a>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="gap-2" disabled>
                <Gift className="h-4 w-4" />
                Open host panel
              </Button>
              <Button variant="outline" className="gap-2" disabled>
                <Monitor className="h-4 w-4" />
                Open TV screen
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Turned off. To run them again, set <span className="font-mono">XMAS_ENABLED</span> to true
              in <span className="font-mono">src/lib/features.ts</span>.
            </p>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Cache"
        description={<>
          Standings, ELO, recaps and the TV board are cached and refresh themselves whenever
          anything changes in the app. Only needed after editing data outside it — e.g. in the
          Turso dashboard — which otherwise shows up within 5 minutes.
        </>}
      >
        <ClearCacheButton />
      </SectionCard>
    </div>
  )
}
