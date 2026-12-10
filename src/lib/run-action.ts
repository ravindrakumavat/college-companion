import { toast } from 'sonner'

import type { ActionResult } from './action-result'

// Run a Server Action from a client handler and show its result as a
// toast. Actions return { ok, message } on every path, so a throw here
// means something unexpected (a dropped connection, a server restart)
// — it becomes an error toast instead of a silent no-op or a button
// stuck on loading.
export async function runAction(
  run: () => Promise<ActionResult>,
  onSuccess?: (result: ActionResult) => void,
): Promise<void> {
  try {
    const result = await run()
    if (result.ok) {
      onSuccess?.(result)
    } else {
      toast.error(result.message)
    }
  } catch {
    toast.error('Something went wrong — try again.')
  }
}
