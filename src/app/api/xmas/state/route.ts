import { NextResponse } from 'next/server'
import { getXmasState } from '@/lib/xmas/state'

export const dynamic = 'force-dynamic'

// Open to everyone: phones and the TV poll this. It holds names, teams and points — nothing private.
export async function GET() {
  const state = await getXmasState()
  return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } })
}
