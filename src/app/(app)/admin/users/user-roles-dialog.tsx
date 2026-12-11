'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'

import type { AdminUserListItem } from '@/lib/admin-data'
import { grantRole, revokeRole } from '@/lib/actions/admin'
import { runAction } from '@/lib/run-action'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Role } from '@prisma/client'

const ROLE_LABEL: Record<Role, string> = {
  STUDENT: 'Student',
  FACULTY: 'Faculty',
  HOD: 'Head of Department',
  COLLEGE_ADMIN: 'College Admin',
  SUPER_ADMIN: 'Platform Admin',
}

const GRANTABLE_ROLES: Role[] = ['STUDENT', 'FACULTY', 'HOD', 'COLLEGE_ADMIN']

// Granting a role does not assign classes (that is A1) and does not
// enrol a student (that is import or promotion) — the dialog says so,
// so an admin does not grant FACULTY and expect classes to appear.
export function UserRolesDialog({
  user,
  isSelf,
  onOpenChange,
}: {
  user: AdminUserListItem | null
  isSelf: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const [grantRoleValue, setGrantRoleValue] = React.useState<string>('')
  const [revoke, setRevoke] = React.useState<Role | null>(null)

  const run = (
    action: (fd: FormData) => Promise<{ ok: boolean; message: string }>,
    role: string,
  ) => {
    if (!user) return
    const fd = new FormData()
    fd.append('userId', user.id)
    fd.append('role', role)
    startTransition(() => {
      void runAction(
        () => action(fd),
        (result) => {
          toast.success(result.message)
          router.refresh()
        },
      )
    })
  }

  const grantable = user ? GRANTABLE_ROLES.filter((r) => !user.roles.includes(r)) : []

  return (
    <>
      <Dialog open={user !== null} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Roles — {user?.name}</DialogTitle>
            <DialogDescription>
              Granting Faculty does not assign classes, and granting Student does not enrol — those
              are separate steps. Changes take effect immediately.
            </DialogDescription>
          </DialogHeader>
          {user ? (
            <div className="space-y-4">
              <div className="space-y-2">
                {user.roles.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No roles assigned.</p>
                ) : (
                  user.roles.map((role) => (
                    <div key={role} className="flex items-center justify-between gap-2">
                      <Badge variant="secondary" className="text-xs font-normal">
                        {ROLE_LABEL[role]}
                      </Badge>
                      {role === 'SUPER_ADMIN' ? (
                        <span className="text-muted-foreground text-xs">
                          Cannot be revoked here
                        </span>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isPending}
                          onClick={() => setRevoke(role)}
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
              {grantable.length > 0 ? (
                <div className="flex gap-2">
                  <Select
                    value={grantRoleValue}
                    onValueChange={(v) => setGrantRoleValue(v ?? '')}
                    items={grantable.map((role) => ({
                      value: role,
                      label: ROLE_LABEL[role],
                    }))}
                  >
                    <SelectTrigger className="flex-1" aria-label="Role to grant">
                      <SelectValue placeholder="Grant a role" />
                    </SelectTrigger>
                    <SelectContent>
                      {grantable.map((role) => (
                        <SelectItem key={role} value={role}>
                          {ROLE_LABEL[role]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    disabled={isPending || grantRoleValue === ''}
                    onClick={() => {
                      if (grantRoleValue !== '') {
                        run(grantRole, grantRoleValue)
                        setGrantRoleValue('')
                      }
                    }}
                  >
                    Grant
                  </Button>
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">
                  Every grantable role is already assigned.
                </p>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={revoke !== null}
        onOpenChange={(open) => {
          if (!open) setRevoke(null)
        }}
        title={revoke ? `Revoke the ${ROLE_LABEL[revoke]} role?` : ''}
        description={
          revoke
            ? isSelf && revoke === 'COLLEGE_ADMIN'
              ? `${user?.name ?? 'This user'} will lose admin access immediately, including this page.`
              : `${user?.name ?? 'This user'} will lose the ${ROLE_LABEL[revoke]} role immediately.`
            : undefined
        }
        confirmLabel="Revoke role"
        destructive
        onConfirm={() => {
          if (revoke) run(revokeRole, revoke)
        }}
      />
    </>
  )
}
