import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import EmptyState from '@/components/common/EmptyState'

// The app's own 404, so a missing page or player keeps the league's theme instead of Next's default
// page. Rendered for unknown URLs and for every `notFound()` call in the app.
export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <EmptyState emoji="🏓" title="This page is out of bounds" hint="The link may be old, or the game or player no longer exists">
        <Link href="/dashboard" className={buttonVariants()}>Back to home</Link>
      </EmptyState>
    </div>
  )
}
