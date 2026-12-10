'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Megaphone, Lock } from 'lucide-react'

import { closeAssignment, publishAssignment } from '@/lib/actions/faculty'
import { runAction } from '@/lib/run-action'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

// Publish / Close buttons for one assignment, shared by the list and
// the edit page. Publish notifies every enrolled student, so it is a
// plain button; closing stops new submissions and has no reopen in
// this slice, so it asks first.
export function AssignmentStatusActions({
  assignmentId,
  status,
  title,
}: {
  assignmentId: string
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED'
  title: string
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [closeOpen, setCloseOpen] = useState(false)

  const run = (action: (fd: FormData) => Promise<{ ok: boolean; message: string }>) => {
    const fd = new FormData()
    fd.set('assignmentId', assignmentId)
    startTransition(async () => {
      await runAction(
        () => action(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  if (status === 'DRAFT') {
    return (
      <Button size="sm" className="gap-1.5" onClick={() => run(publishAssignment)}>
        <Megaphone className="h-3.5 w-3.5" /> Publish
      </Button>
    )
  }
  if (status === 'PUBLISHED') {
    return (
      <>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setCloseOpen(true)}>
          <Lock className="h-3.5 w-3.5" /> Close
        </Button>
        <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Close “{title}”?</DialogTitle>
              <DialogDescription>
                Students will no longer be able to submit. Grading the submissions you already have
                still works.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Keep open</DialogClose>
              <Button
                variant="destructive"
                onClick={() => {
                  setCloseOpen(false)
                  run(closeAssignment)
                }}
              >
                Close assignment
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </>
    )
  }
  return null
}
