'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { Filter, MoreHorizontal, Search, UserRound } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { AdminUsersData, AdminUserListItem } from '@/lib/admin-data'
import {
  deactivateUser,
  reactivateUser,
  resetUserAccess,
  resendInvite,
  revokeUserSessions,
} from '@/lib/actions/admin'
import { runAction } from '@/lib/run-action'
import { toast } from 'sonner'
import { useFilterParams } from '@/components/shared/use-filter-params'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { GlassCard } from '@/components/shared/glass-card'
import { Pagination } from '@/components/shared/pagination'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { UserRolesDialog } from './user-roles-dialog'

const ROLE_LABEL: Record<string, string> = {
  STUDENT: 'Student',
  FACULTY: 'Faculty',
  HOD: 'Head of Department',
  COLLEGE_ADMIN: 'College Admin',
}

const ROLE_FILTERS = [
  { label: 'All roles', key: 'all' },
  { label: 'Student', key: 'STUDENT' },
  { label: 'Faculty', key: 'FACULTY' },
  { label: 'Head of Department', key: 'HOD' },
  { label: 'College Admin', key: 'COLLEGE_ADMIN' },
] as const

const STATUS_FILTERS = [
  { label: 'All statuses', key: 'all' },
  { label: 'Active', key: 'active' },
  { label: 'Deactivated', key: 'deactivated' },
  { label: 'Invite pending', key: 'pending' },
] as const

function statusOf(user: AdminUserListItem): { label: string; className: string } {
  if (!user.isActive)
    return {
      label: 'Deactivated',
      className:
        'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-500',
    }
  if (user.mustSetPassword)
    return {
      label: 'Invite pending',
      className:
        'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
    }
  return {
    label: 'Active',
    className:
      'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  }
}

type ConfirmKind = 'deactivate' | 'reactivate' | 'reset' | 'signout' | 'resend'

const CONFIRM_COPY: Record<
  ConfirmKind,
  { title: string; description: (u: AdminUserListItem) => string; confirmLabel: string }
> = {
  deactivate: {
    title: 'Deactivate this account?',
    description: (u) =>
      `${u.name} will not be able to sign in, and will be signed out everywhere immediately. Their records stay untouched.`,
    confirmLabel: 'Deactivate',
  },
  reactivate: {
    title: 'Reactivate this account?',
    description: (u) => `${u.name} will be able to sign in again with their existing password.`,
    confirmLabel: 'Reactivate',
  },
  reset: {
    title: 'Reset access for this account?',
    description: (u) =>
      `A password-reset email will be sent to ${u.email}, and ${u.name} will be signed out everywhere. If no email service is configured, the sign-out still happens.`,
    confirmLabel: 'Reset access',
  },
  signout: {
    title: 'Sign this account out everywhere?',
    description: (u) => `${u.name} will be signed out on all devices and must sign in again.`,
    confirmLabel: 'Sign out everywhere',
  },
  resend: {
    title: 'Re-send the invite?',
    description: (u) => `A fresh activation email will be sent to ${u.email}.`,
    confirmLabel: 'Re-send invite',
  },
}

export function AdminUsersView({
  data,
  currentUserId,
}: {
  data: AdminUsersData
  currentUserId: string
}) {
  const router = useRouter()
  const { q, setQ, pushParams } = useFilterParams(data.q)
  const [isPending, startTransition] = React.useTransition()
  const [confirm, setConfirm] = React.useState<{
    kind: ConfirmKind
    user: AdminUserListItem
  } | null>(null)
  const [rolesUser, setRolesUser] = React.useState<AdminUserListItem | null>(null)
  // Re-resolve the dialog's user from the fresh list after every
  // refresh, so a granted role shows immediately instead of the
  // stale snapshot captured when the dialog opened.
  const dialogUser = rolesUser ? (data.users.find((u) => u.id === rolesUser.id) ?? rolesUser) : null

  const run = (
    action: (fd: FormData) => Promise<{ ok: boolean; message: string }>,
    user: AdminUserListItem,
  ) => {
    const fd = new FormData()
    fd.append('userId', user.id)
    startTransition(() => {
      void runAction(
        () => action(fd),
        (result) => {
          // Success feedback, including the honest email-failure
          // warning on access reset — runAction only toasts errors.
          toast.success(result.message)
          router.refresh()
        },
      )
    })
  }

  const confirmAction = (kind: ConfirmKind, user: AdminUserListItem) => {
    switch (kind) {
      case 'deactivate':
        return run(deactivateUser, user)
      case 'reactivate':
        return run(reactivateUser, user)
      case 'reset':
        return run(resetUserAccess, user)
      case 'signout':
        return run(revokeUserSessions, user)
      case 'resend':
        return run(resendInvite, user)
    }
  }

  return (
    <div className="space-y-6">
      <GlassCard className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name, email or roll number"
              className="pl-9"
              aria-label="Search users"
            />
          </div>
          <div className="flex gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
                <Filter className="h-3.5 w-3.5" />
                {ROLE_FILTERS.find((f) => f.key === (data.role ?? 'all'))?.label ?? 'All roles'}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Role</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup
                  value={data.role ?? 'all'}
                  onValueChange={(v) =>
                    pushParams({ role: v === 'all' ? undefined : v, page: '1' })
                  }
                >
                  {ROLE_FILTERS.map((f) => (
                    <DropdownMenuRadioItem key={f.key} value={f.key}>
                      {f.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
                <Filter className="h-3.5 w-3.5" />
                {STATUS_FILTERS.find((f) => f.key === (data.status ?? 'all'))?.label ??
                  'All statuses'}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Status</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup
                  value={data.status ?? 'all'}
                  onValueChange={(v) =>
                    pushParams({ status: v === 'all' ? undefined : v, page: '1' })
                  }
                >
                  {STATUS_FILTERS.map((f) => (
                    <DropdownMenuRadioItem key={f.key} value={f.key}>
                      {f.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <p className="text-muted-foreground mt-3 text-xs">
          {data.total} {data.total === 1 ? 'user' : 'users'} in this view ·{' '}
          {data.readOnly ? 'Department' : 'College'} totals: {data.counts.active} active ·{' '}
          {data.counts.deactivated} deactivated · {data.counts.pending} invite pending
        </p>
      </GlassCard>

      {data.users.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No users match these filters. Try a different search or filter.
          </p>
        </GlassCard>
      ) : (
        <GlassCard className="divide-border divide-y overflow-hidden">
          {data.users.map((user) => {
            const status = statusOf(user)
            const isSelf = user.id === currentUserId
            return (
              <div key={user.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                <span className="bg-muted text-primary mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
                  <UserRound className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="text-sm font-semibold tracking-tight">
                      {user.name}
                      {isSelf ? (
                        <span className="text-muted-foreground font-normal"> (you)</span>
                      ) : null}
                    </p>
                    <Badge variant="outline" className={cn('text-[11px]', status.className)}>
                      {status.label}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground mt-0.5 truncate text-xs">
                    {user.email}
                    {user.rollNumber ? ` · ${user.rollNumber}` : ''}
                    {user.departmentName ? ` · ${user.departmentName}` : ''}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {user.roles.map((role) => (
                      <Badge key={role} variant="secondary" className="text-[11px] font-normal">
                        {ROLE_LABEL[role] ?? role}
                      </Badge>
                    ))}
                  </div>
                </div>
                {!data.readOnly ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Actions for ${user.name}`}
                        />
                      }
                      disabled={isPending}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>Actions</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {user.mustSetPassword ? (
                        <DropdownMenuItem onClick={() => setConfirm({ kind: 'resend', user })}>
                          Re-send invite
                        </DropdownMenuItem>
                      ) : null}
                      {user.isActive && !isSelf ? (
                        <DropdownMenuItem onClick={() => setConfirm({ kind: 'deactivate', user })}>
                          Deactivate
                        </DropdownMenuItem>
                      ) : null}
                      {!user.isActive ? (
                        <DropdownMenuItem onClick={() => setConfirm({ kind: 'reactivate', user })}>
                          Reactivate
                        </DropdownMenuItem>
                      ) : null}
                      {user.isActive && !user.mustSetPassword ? (
                        <DropdownMenuItem onClick={() => setConfirm({ kind: 'reset', user })}>
                          Reset password
                        </DropdownMenuItem>
                      ) : null}
                      {user.isActive ? (
                        <DropdownMenuItem onClick={() => setConfirm({ kind: 'signout', user })}>
                          Sign out everywhere
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setRolesUser(user)}>
                        Manage roles
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
            )
          })}
        </GlassCard>
      )}

      {data.totalPages > 1 ? <Pagination page={data.page} totalPages={data.totalPages} /> : null}

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null)
        }}
        title={confirm ? CONFIRM_COPY[confirm.kind].title : ''}
        description={confirm ? CONFIRM_COPY[confirm.kind].description(confirm.user) : undefined}
        confirmLabel={confirm ? CONFIRM_COPY[confirm.kind].confirmLabel : 'Confirm'}
        destructive={confirm?.kind === 'deactivate'}
        onConfirm={() => {
          if (confirm) confirmAction(confirm.kind, confirm.user)
        }}
      />

      <UserRolesDialog
        user={dialogUser}
        isSelf={dialogUser?.id === currentUserId}
        onOpenChange={(open) => {
          if (!open) setRolesUser(null)
        }}
      />
    </div>
  )
}
