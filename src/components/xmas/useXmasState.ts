'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { XmasState } from '@/lib/xmas/types'

/**
 * Polls /api/xmas/state. The league DB has no push channel, and for a dozen phones and a TV a
 * short poll is simpler than adding one. `refresh()` lets a screen update right after an action
 * instead of waiting for the next tick.
 */
export function useXmasState(intervalMs = 1500) {
  const [state, setState] = useState<XmasState | null>(null)
  const [offline, setOffline] = useState(false)
  // Server clock minus this device's clock, so countdowns agree across phones and the TV.
  const [clockOffset, setClockOffset] = useState(0)
  const inFlight = useRef(false)
  const revealTimers = useRef<ReturnType<typeof setTimeout>[]>([])
  const scheduledFor = useRef<number | null>(null)

  const refresh = useCallback(async function refreshState() {
    if (inFlight.current) return
    inFlight.current = true
    try {
      const res = await fetch('/api/xmas/state', { cache: 'no-store' })
      if (!res.ok) throw new Error(String(res.status))
      const data: XmasState = await res.json()
      if (data.quiz) setClockOffset(data.quiz.serverNow - Date.now())
      setState(data)
      setOffline(false)
      // An automatic reveal is coming: fetch again right when it's due, so the answer appears on
      // the "1" rather than up to a poll later. Twice, in case a regular poll is mid-flight then.
      const revealAt = data.quiz?.revealAt ?? null
      if (revealAt !== null && revealAt !== scheduledFor.current && data.quiz) {
        scheduledFor.current = revealAt
        revealTimers.current.forEach(clearTimeout)
        const wait = revealAt - data.quiz.serverNow
        if (wait > 0 && wait < 10_000) {
          revealTimers.current = [wait + 80, wait + 450].map(ms => setTimeout(() => { void refreshState() }, ms))
        }
      }
    } catch {
      setOffline(true)
    } finally {
      inFlight.current = false
    }
  }, [])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, intervalMs)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    const timers = revealTimers.current
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
      timers.forEach(clearTimeout)
    }
  }, [refresh, intervalMs])

  return { state, offline, refresh, clockOffset }
}

/** Milliseconds since the question opened, on the server's clock (ticking locally). */
export function useElapsedMs(startedAt: number | null, clockOffset: number, running: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    // 100 ms so the synchronised reveal after the 3-2-1 lands within a tenth of a second.
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [running])
  return startedAt === null ? 0 : now + clockOffset - startedAt
}

/** Seconds left on the open question (ticking locally), or null when no countdown is running. */
export function useCountdown(startedAt: number | null, seconds: number, clockOffset: number, running: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(id)
  }, [running])
  if (!running || startedAt === null) return null
  const leftMs = startedAt + seconds * 1000 - (now + clockOffset)
  return Math.max(0, Math.ceil(leftMs / 1000))
}

/** POST JSON and return the error message, or null on success. */
export async function postJson(url: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (res.ok) return null
    const data = await res.json().catch(() => ({}))
    return data.error ?? `Something went wrong (${res.status})`
  } catch {
    return 'No connection, try again'
  }
}
