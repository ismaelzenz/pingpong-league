import { NextResponse } from 'next/server'
import { XMAS_ENABLED, xmasOff } from '@/lib/features'
import { getXmasState } from '@/lib/xmas/state'

export const dynamic = 'force-dynamic'

// Open to everyone: phones and the TV poll this. It holds names, teams and points — nothing private.
export async function GET() {
  if (!XMAS_ENABLED) return xmasOff()
  const state = await getXmasState()
  return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } })
}
