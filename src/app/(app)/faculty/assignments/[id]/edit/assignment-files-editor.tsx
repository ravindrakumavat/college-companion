'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { FileText, Trash2 } from 'lucide-react'

import type { AssignmentFileView } from '@/lib/faculty-data'
import { removeAssignmentFile } from '@/lib/actions/faculty'
import { runAction } from '@/lib/run-action'
import { formatBytes } from '@/lib/utils'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'

// Attached files on the edit page: names, sizes, the honest
// unscanned label, and a remove button when the caller may edit.
// Downloads use the shared /api/files/[id] route — the owner can
// download, enrolled students of the section can download; an HoD
// viewing another faculty member's assignment sees the names only
// (the route's scope check is student-based), so no link is rendered
// for them.
export function AssignmentFilesEditor({
  assignmentId,
  files,
  canRemove,
  canDownload,
}: {
  assignmentId: string
  files: AssignmentFileView[]
  canRemove: boolean
  canDownload: boolean
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()

  const remove = (fileId: string) => {
    const fd = new FormData()
    fd.set('assignmentId', assignmentId)
    fd.set('fileId', fileId)
    startTransition(async () => {
      await runAction(
        () => removeAssignmentFile(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  return (
    <GlassCard className="space-y-3 p-6">
      <h2 className="text-sm font-semibold">Attached files</h2>
      {files.length === 0 ? (
        <p className="text-muted-foreground text-sm leading-relaxed">
          No files attached yet. Add one from the form above — students in the section can download
          it once the assignment is published.
        </p>
      ) : (
        <ul className="space-y-2">
          {files.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <FileText className="text-muted-foreground h-4 w-4 shrink-0" />
                {canDownload ? (
                  <a href={`/api/files/${f.id}`} className="truncate font-medium hover:underline">
                    {f.fileName}
                  </a>
                ) : (
                  <span className="truncate font-medium">{f.fileName}</span>
                )}
                <span className="text-muted-foreground shrink-0">· {formatBytes(f.sizeBytes)}</span>
                <span className="text-muted-foreground hidden shrink-0 sm:inline">
                  · Not scanned for viruses yet
                </span>
              </span>
              {canRemove ? (
                <Button size="sm" variant="ghost" className="gap-1" onClick={() => remove(f.id)}>
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  )
}
