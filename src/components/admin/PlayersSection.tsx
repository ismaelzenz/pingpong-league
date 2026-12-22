import { Archive, Trash2, UserMinus, UserX } from 'lucide-react'
import type { Tournament } from '@/lib/db/schema'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import SectionCard from '@/components/common/SectionCard'
import AddPlayerForm from '@/components/admin/AddPlayerForm'
import AdminResetPasswordButton from '@/components/admin/AdminResetPasswordButton'
import ArchiveUserButton from '@/components/admin/ArchiveUserButton'
import DeleteUserButton from '@/components/admin/DeleteUserButton'
import EliminatePlayerButton from '@/components/admin/EliminatePlayerButton'
import InviteLink from '@/components/admin/InviteLink'
import UnenrollButton from '@/components/admin/UnenrollButton'
import { isAdmin } from '@/lib/auth/admins'

export interface PlayerAccount {
  id: number
  name: string
  email: string
  archivedAt: string | null
}

interface Props {
  selected: Tournament | null
  accounts: PlayerAccount[]
  /** userId → participant id in the selected tournament. */
  participantIdByUser: Map<number, number>
  /** Users with at least one game in any tournament (their account can't be deleted). */
  usersInGames: Set<number>
  eligibleUsers: { id: number; name: string; email: string }[]
}

/** The removal actions, in order from lightest to heaviest, as the API actually applies them. */
function RemovalLegend({ status }: { status: Tournament['status'] | null }) {
  const items = [
    status === 'registration' && {
      icon: UserX, label: 'Unenroll', tone: 'text-red-500',
      text: 'Takes them off the tournament roster. No games exist yet, so nothing else changes.',
    },
    status === 'active' && {
      icon: UserMinus, label: 'Eliminate', tone: 'text-red-500',
      text: 'Takes them out of the tournament and deletes all their games, played ones included. Standings and the schedule are recalculated.',
    },
    {
      icon: Archive, label: 'Mark as left', tone: 'text-amber-600',
      text: 'Hides them from player pickers but keeps all their history. Can be undone with Reactivate.',
    },
    {
      icon: Trash2, label: 'Delete', tone: 'text-red-500',
      text: 'Permanently deletes the account and login. Only offered for accounts with no league or ELO games.',
    },
  ].filter(x => !!x)

  return (
    <ul className="space-y-1.5 rounded-lg bg-muted/50 p-3 text-xs">
      {items.map(({ icon: Icon, label, tone, text }) => (
        <li key={label} className="flex gap-2">
          <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${tone}`} />
          <span className="text-muted-foreground">
            <strong className="font-medium text-foreground">{label}</strong> — {text}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Players tab: add people to the managed tournament, invite new ones, manage every account. */
export default function PlayersSection({ selected, accounts, participantIdByUser, usersInGames, eligibleUsers }: Props) {
  // Enrolled first, then everyone else, then people who've left — alphabetical within each group.
  const rank = (a: PlayerAccount) => (a.archivedAt ? 2 : participantIdByUser.has(a.id) ? 0 : 1)
  const rows = [...accounts].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  const activeCount = accounts.filter(a => !a.archivedAt).length
  const status = selected?.status ?? null

  return (
    <div className="space-y-6">
      {selected && selected.status !== 'finished' && (
        <SectionCard
          title={selected.status === 'registration' ? 'Add a player' : 'Add a player mid-season'}
          description={
            selected.status === 'registration'
              ? `Players don’t self-join, so add each one to ${selected.name} here from their account`
              : `Adds the player to ${selected.name} against everyone (home & away). Past matchdays become catch-up games; the rest are slotted into upcoming matchdays.`
          }
        >
          <AddPlayerForm
            tournamentId={selected.id}
            eligibleUsers={eligibleUsers}
            phase={selected.status === 'registration' ? 'registration' : 'active'}
          />
        </SectionCard>
      )}

      {selected && (
        <SectionCard
          title="Invite players"
          description="Share this link so colleagues can create an account, then add them above"
        >
          <InviteLink tournamentId={selected.id} />
        </SectionCard>
      )}

      <SectionCard
        title={<>Players ({activeCount})</>}
        contentClassName="space-y-3"
        description={
          selected
            ? <><strong>In tournament</strong> marks who is playing in {selected.name}.</>
            : 'No tournament is running right now'
        }
      >
        <RemovalLegend status={status} />

        <div className="space-y-2">
          {rows.length === 0 && <p className="text-sm text-muted-foreground">No accounts yet</p>}
          {rows.map((u, i) => {
            const participantId = participantIdByUser.get(u.id)
            const admin = isAdmin(u.email)
            return (
              <div key={u.id}>
                {i > 0 && <Separator className="mb-2" />}
                <div className="flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 font-medium">
                      <span className={`truncate ${u.archivedAt ? 'text-muted-foreground' : ''}`}>{u.name}</span>
                      {admin && <Badge variant="secondary" className="text-[10px] shrink-0">Admin</Badge>}
                      {participantId != null && <Badge variant="outline" className="text-[10px] shrink-0">In tournament</Badge>}
                      {u.archivedAt && <Badge variant="outline" className="text-[10px] shrink-0 border-amber-500/50 text-amber-600">Left</Badge>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                    {!u.archivedAt && <AdminResetPasswordButton email={u.email} name={u.name} />}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    {participantId != null && status === 'registration' && (
                      <UnenrollButton participantId={participantId} playerName={u.name} />
                    )}
                    {participantId != null && status === 'active' && (
                      <EliminatePlayerButton participantId={participantId} playerName={u.name} />
                    )}
                    {!admin && <ArchiveUserButton userId={u.id} name={u.name} archived={!!u.archivedAt} />}
                    {!admin && !usersInGames.has(u.id) && <DeleteUserButton userId={u.id} name={u.name} email={u.email} />}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </SectionCard>
    </div>
  )
}
