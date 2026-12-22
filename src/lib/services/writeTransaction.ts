import { db } from '@/lib/db'

/** The app's database, or a transaction on it. */
export type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Run `work` in a write transaction, one writer at a time.
 *
 * libSQL runs write transactions one at a time, and refuses the second writer with SQLITE_BUSY
 * rather than queueing it — so the queueing happens here: back off and retry. Giving up after ~3s
 * still surfaces a database that is genuinely stuck. `work` may run more than once, so it must
 * read the state it acts on inside the transaction.
 */
export async function withWriteTransaction<T>(work: (tx: Executor) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(work, { behavior: 'immediate' })
    } catch (e) {
      if (attempt >= 5 || !isBusy(e)) throw e
      await new Promise(r => setTimeout(r, 100 * 2 ** attempt))
    }
  }
}

/** Whether an error is libSQL refusing a write because another transaction holds the lock. */
function isBusy(e: unknown): boolean {
  for (let cur = e; cur instanceof Error; cur = cur.cause) {
    if ((cur as { code?: unknown }).code === 'SQLITE_BUSY' || cur.message.includes('SQLITE_BUSY')) return true
  }
  return false
}
