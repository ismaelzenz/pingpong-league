import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Christmas Games',
  description: 'Office Christmas games',
}

// Fixed festive look, independent of the league's light/dark theme: the TV and phones should all
// look the same whatever their settings are.
export default function XmasLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,#14532d_0%,#052e16_45%,#020617_100%)] text-slate-50">
      {children}
    </div>
  )
}
