import Link from 'next/link'
import { Award } from 'lucide-react'
import type { Tournament } from '@/lib/db/schema'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import SectionCard from '@/components/common/SectionCard'
import AdminActions from '@/components/admin/AdminActions'
import { adminHref } from '@/components/admin/AdminTabs'
import BreakWeeksForm from '@/components/admin/BreakWeeksForm'
import CreateTournamentForm from '@/components/admin/CreateTournamentForm'
import DeleteTournamentButton from '@/components/admin/DeleteTournamentButton'
import EloTournamentToggle from '@/components/admin/EloTournamentToggle'
import SetLiveButton from '@/components/admin/SetLiveButton'
import StartDateForm from '@/components/admin/StartDateForm'
import WhatsNewControl from '@/components/admin/WhatsNewControl'

function parseBreakWeeks(raw: string | null): string[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

interface Props {
  manageable: Tournament[]
  finished: Tournament[]
  selected: Tournament | null
  overdueMatchdays: { id: number; number: number; count: number }[]
  participantCount: number
  recordedGames: number
  whatsNewEnabled: boolean
  whatsNewDismissed: number
  totalMembers: number
}

/** Season tab: pick the tournament, run it, and set up the next one. */
export default function SeasonSection({
  manageable, finished, selected, overdueMatchdays, participantCount, recordedGames,
  whatsNewEnabled, whatsNewDismissed, totalMembers,
}: Props) {
  return (
    <div className="space-y-6">
      {/* Tournament switcher — swap between concurrent tournaments (e.g. the live one and a
          test copy). Only the tournament marked "Live" is visible to players. */}
      {manageable.length > 0 && (
        <SectionCard
          title="Tournaments" compact
          description={<>
            Only the <strong>Live</strong> tournament is visible to players. Create extra ones to test or
            fix bugs without touching the live season.
          </>}
        >
          <div className="flex flex-wrap gap-2">
            {manageable.map(tour => (
              <Link
                key={tour.id}
                href={adminHref('season', tour.id)}
                className={cn(
                  buttonVariants({ variant: selected?.id === tour.id ? 'default' : 'outline', size: 'sm' }),
                  'gap-2',
                )}
              >
                {tour.name}
                {tour.isLive && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">LIVE</Badge>
                )}
              </Link>
            ))}
          </div>
        </SectionCard>
      )}

      {overdueMatchdays.length > 0 && (
        <Card className="ring-yellow-400 bg-yellow-50 dark:ring-yellow-500/50 dark:bg-yellow-950/40">
          <CardContent className="pt-4 pb-4 space-y-2">
            <p className="text-sm font-semibold text-yellow-800 dark:text-yellow-300">⚠️ Unplayed games from past matchdays</p>
            <p className="text-xs text-yellow-700 dark:text-yellow-400">The following matchdays have ended with games still pending. Go to each matchday to forfeit or reschedule individual games.</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {overdueMatchdays.map(md => (
                <Link key={md.id} href={`/matchdays/${md.id}`}>
                  <Badge variant="outline" className="border-yellow-400 text-yellow-800 dark:text-yellow-300 hover:bg-yellow-100 dark:hover:bg-yellow-900/40 cursor-pointer">
                    Matchday {md.number} — {md.count} unplayed
                  </Badge>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {selected && (
        <>
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    {selected.name}
                    {selected.isLive && <Badge variant="secondary">Live</Badge>}
                  </CardTitle>
                  <CardDescription>{selected.isLive ? 'Visible to players' : 'Hidden from players (test/standby)'}</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  {!selected.isLive && <SetLiveButton tournamentId={selected.id} />}
                  <Badge variant={selected.status === 'active' ? 'default' : 'outline'}>
                    {selected.status === 'registration' ? 'Registration open' : 'Active'}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <AdminActions tournamentId={selected.id} status={selected.status} participantCount={participantCount} />
            </CardContent>
          </Card>

          {selected.status === 'registration' && (
            <SectionCard
              title="Start date"
              description={<>
                When play begins. Matchday 1 lands on the week of this date; leave it blank to start
                the week after you generate the schedule.
              </>}
            >
              <StartDateForm tournamentId={selected.id} initialDate={selected.startDate} />
            </SectionCard>
          )}

          {selected.status === 'registration' && (
            <SectionCard
              title="Schedule breaks"
              description={<>
                Weeks to leave matchday-free (holidays, summer break…). Set these before starting —
                the generated schedule skips them.
              </>}
            >
              <BreakWeeksForm tournamentId={selected.id} initialWeeks={parseBreakWeeks(selected.breakWeeks)} />
            </SectionCard>
          )}

          <SectionCard
            title="ELO"
            description={<>
              Whether this season&apos;s results move players&apos; lifetime ELO ratings. Changeable at any
              time — switching it on midway asks what to do with the games already played.
            </>}
          >
            <EloTournamentToggle
              tournamentId={selected.id}
              countsForElo={selected.countsForElo}
              eloCountsFrom={selected.eloCountsFrom}
              playedGames={recordedGames}
            />
          </SectionCard>
        </>
      )}

      <SectionCard
        title={<>What&apos;s new banner</>}
        description={<>
          The release note members see at the top of every page. It stays up until you turn it
          off; each person only sees it until they dismiss it.
        </>}
      >
        <WhatsNewControl enabled={whatsNewEnabled} dismissedCount={whatsNewDismissed} totalMembers={totalMembers} />
      </SectionCard>

      {/* Always available: spin up another tournament (e.g. a bug-repro copy) any time. */}
      <SectionCard
        title="Create a tournament"
        description={<>
          {manageable.length === 0
            ? 'Start a new season. The first one becomes the live tournament players see.'
            : 'Add another tournament. It stays hidden from players until you set it live.'}
        </>}
      >
        <CreateTournamentForm />
      </SectionCard>

      {finished.length > 0 && (
        <SectionCard title="Past tournaments" contentClassName="space-y-2">
          {finished.map(tour => (
            <div key={tour.id} className="flex items-center justify-between text-sm">
              <span>{tour.name}</span>
              <div className="flex items-center gap-2">
                <Link
                  href={`/recap/${tour.id}`}
                  className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'gap-1.5 text-muted-foreground')}
                >
                  <Award className="h-3.5 w-3.5" />
                  Recap
                </Link>
                <Badge variant="secondary">Finished</Badge>
                <DeleteTournamentButton tournamentId={tour.id} name={tour.name} />
              </div>
            </div>
          ))}
        </SectionCard>
      )}
    </div>
  )
}
