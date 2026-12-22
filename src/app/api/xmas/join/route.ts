import { NextRequest, NextResponse } from 'next/server'
import { XMAS_ENABLED, xmasOff } from '@/lib/features'
// cache: private — writes only the xmas_* tables, which no cached league read includes (see lib/cache.ts).
import { eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { readJson } from '@/lib/http'
import { xmasPlayers } from '@/lib/xmas/schema'
import { getCurrentPlayer, PLAYER_COOKIE, PLAYER_COOKIE_OPTS } from '@/lib/xmas/state'
import { NAME_MAX } from '@/lib/xmas/types'

export const dynamic = 'force-dynamic'

const COOKIE_OPTS = PLAYER_COOKIE_OPTS

/**
 * Join with a name. No passwords: a phone is identified by a random token in its cookie.
 * Typing a name that's already taken signs this phone in as that player — that's how someone
 * gets back in after closing a private tab or switching phones.
 */
export async function POST(req: NextRequest) {
  if (!XMAS_ENABLED) return xmasOff()
  const body = await readJson(req)
  if (body instanceof NextResponse) return body

  const name = typeof body?.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : ''
  if (!name) return NextResponse.json({ error: 'Enter your name' }, { status: 400 })
  if (name.length > NAME_MAX) return NextResponse.json({ error: `Keep it under ${NAME_MAX} characters` }, { status: 400 })

  const existing = await db.select().from(xmasPlayers)
    .where(sql`lower(${xmasPlayers.name}) = lower(${name})`).get()

  let token: string
  if (existing) {
    token = existing.token
  } else {
    const current = await getCurrentPlayer()
    if (current) {
      // Same phone, new name: a typo fix, not a new person.
      await db.update(xmasPlayers).set({ name }).where(eq(xmasPlayers.id, current.id))
      token = current.token
    } else {
      token = crypto.randomUUID()
      await db.insert(xmasPlayers).values({ name, token })
    }
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set(PLAYER_COOKIE, token, COOKIE_OPTS)
  return res
}

/** "Not you?" — forget this phone's player. The player row stays, so they can rejoin by name. */
export async function DELETE() {
  if (!XMAS_ENABLED) return xmasOff()
  const res = NextResponse.json({ ok: true })
  res.cookies.set(PLAYER_COOKIE, '', { ...COOKIE_OPTS, maxAge: 0 })
  return res
}
