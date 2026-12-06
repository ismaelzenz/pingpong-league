'use client'

import { useLayoutEffect, useRef, useState } from 'react'

/**
 * The TV page is exactly one screen high and its text is sized to the screen width, so a tall
 * screen (a game's rules, say) would be cut off, and browser zoom can't help. This centres its
 * content in the space available and, only when it doesn't fit, scales it down until it does.
 */
export default function FitToScreen({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  useLayoutEffect(() => {
    const o = outer.current
    const i = inner.current
    if (!o || !i) return
    const fit = () => {
      // offsetHeight is the layout size, unaffected by the scale applied below: no feedback loop.
      const need = i.offsetHeight
      const have = o.clientHeight
      setScale(need > have && have > 0 ? Math.max(0.3, have / need) : 1)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(o)
    ro.observe(i)
    fit()
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={outer} className="flex min-h-0 flex-1 flex-col justify-center overflow-hidden">
      {/* Overflow spills evenly above and below the centre, so scaling from the centre fits it exactly. */}
      <div
        ref={inner}
        className={`flex w-full shrink-0 flex-col ${className}`}
        style={{ transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: 'center' }}
      >
        {children}
      </div>
    </div>
  )
}
