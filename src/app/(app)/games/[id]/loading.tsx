// The game page's own skeleton: title, the two-player card and the result buttons, in the page's
// narrow column, so opening a game (often straight from a push notification or the catch-up card)
// doesn't flash the generic list placeholder first.
export default function Loading() {
  return (
    <div className="mx-auto max-w-lg space-y-4 animate-pulse" aria-busy="true" aria-label="Loading game">
      <div className="h-4 w-24 rounded bg-muted/70" />
      <div className="flex items-start justify-between">
        <div className="space-y-2">
          <div className="h-6 w-36 rounded-md bg-muted" />
          <div className="h-4 w-24 rounded bg-muted/70" />
        </div>
        <div className="h-5 w-24 rounded-full bg-muted" />
      </div>
      <div className="flex items-center justify-around rounded-xl border p-5">
        {[0, 1].map(i => (
          <div key={i} className="flex flex-col items-center gap-2">
            <div className="h-14 w-14 rounded-full bg-muted" />
            <div className="h-4 w-16 rounded bg-muted/70" />
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-xl border p-4">
        <div className="h-5 w-28 rounded bg-muted" />
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map(i => <div key={i} className="h-14 rounded-lg bg-muted/70" />)}
        </div>
      </div>
    </div>
  )
}
