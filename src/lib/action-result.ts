import { captureException } from '@/lib/monitoring'

// Post-commit steps (audit log, notifications) must never fail an
// action whose write already landed: log the failure and continue,
// exactly like the scan step (scanUploadedFile) already does.
export async function bestEffort(label: string, run: () => Promise<unknown>): Promise<void> {
  try {
    await run()
  } catch (error) {
    console.error(`${label} failed:`, error)
    captureException(error, `bestEffort ${label}`)
  }
}

// The result contract for Server Actions: every action returns
// { ok, message } on every path so the UI can show it as-is —
// unexpected failures are caught and reported, never thrown.
export type ActionResult = { ok: boolean; message: string }
