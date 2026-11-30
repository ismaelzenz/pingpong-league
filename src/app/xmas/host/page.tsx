import { eq } from 'drizzle-orm'
import { requireAdminSession } from '@/lib/auth/session'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { xmasState } from '@/lib/xmas/schema'
import { getStateRow, isEventHost } from '@/lib/xmas/state'
import HostPanel from '@/components/xmas/HostPanel'
import TakeOverHost from '@/components/xmas/TakeOverHost'

export const dynamic = 'force-dynamic'

/**
 * Host controls. /xmas is open to everyone, so this page guards itself: pong admins only, and of
 * those only the one holding the host claim. The first admin to get here claims it; any later
 * admin sees who's hosting and can take over deliberately.
 */
export default async function XmasHostPage() {
  const session = await requireAdminSession()
  let state = await getStateRow()

  if (state && state.hostUserId === null) {
    await db.update(xmasState).set({ hostUserId: session.userId }).where(eq(xmasState.id, 1))
    state = { ...state, hostUserId: session.userId }
  }

  if (!isEventHost(session, state)) {
    const host = state?.hostUserId
      ? await db.select({ name: users.name }).from(users).where(eq(users.id, state.hostUserId)).get()
      : null
    return <TakeOverHost hostName={host?.name ?? 'Someone else'} />
  }

  return <HostPanel />
}
