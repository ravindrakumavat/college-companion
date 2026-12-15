'use client'

import * as React from 'react'
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import {
  Award,
  Bell,
  CalendarCheck,
  CalendarRange,
  CheckCheck,
  ClipboardCheck,
  Megaphone,
  MessageSquareWarning,
  Settings2,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type { AnnouncementItem, NotificationListItem } from '@/lib/student-data'
import { markAllNotificationsRead, markNotificationRead } from '@/lib/actions/student'
import { runAction } from '@/lib/run-action'
import { useFilterParams } from '@/components/shared/use-filter-params'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Pagination } from '@/components/shared/pagination'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

const filters = [
  'ALL',
  'ATTENDANCE',
  'ASSIGNMENT',
  'EXAM',
  'ANNOUNCEMENT',
  'COMPLAINT',
  'GRADE',
  'SYSTEM',
] as const

const iconMap: Record<string, React.ElementType> = {
  ATTENDANCE: CalendarCheck,
  ASSIGNMENT: ClipboardCheck,
  EXAM: CalendarRange,
  ANNOUNCEMENT: Megaphone,
  COMPLAINT: MessageSquareWarning,
  GRADE: Award,
  SYSTEM: Settings2,
}

const tintMap: Record<string, string> = {
  ATTENDANCE: 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
  ASSIGNMENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  EXAM: 'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
  ANNOUNCEMENT: 'bg-blue-100 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300',
  COMPLAINT: 'bg-orange-100 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300',
  GRADE: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300',
  SYSTEM: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
}

function formatTime(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

type NotificationsData = {
  items: NotificationListItem[]
  total: number
  unreadCount: number
  totalPages: number
  page: number
}

export function NotificationsView({
  data,
  announcements,
  filters: activeFilters,
}: {
  data: NotificationsData
  announcements: AnnouncementItem[]
  filters: { type: string }
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  // No search box here — only pushParams is used.
  const { pushParams } = useFilterParams('')

  const markAllRead = () => {
    startTransition(async () => {
      await runAction(
        () => markAllNotificationsRead(),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const markOneRead = (id: string) => {
    const fd = new FormData()
    fd.set('notificationId', id)
    startTransition(async () => {
      await runAction(
        () => markNotificationRead(fd),
        () => router.refresh(),
      )
    })
  }

  const pinned = announcements.filter((a) => a.pinned)
  const recent = announcements.filter((a) => !a.pinned)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Notification centre"
        title="Stay aware. Stay calm."
        description="Reminders and updates surface here in the same calm tone you set in the app."
        actions={
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={markAllRead}
            disabled={isPending || data.unreadCount === 0}
          >
            <CheckCheck className="h-3.5 w-3.5" /> Mark all read
          </Button>
        }
      />

      <GlassCard className="flex flex-wrap items-center gap-2 p-2.5">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => pushParams({ type: f === 'ALL' ? undefined : f, page: '1' })}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition-colors',
              activeFilters.type === f
                ? 'bg-primary text-primary-foreground border-primary'
                : 'border-border hover:bg-muted text-muted-foreground',
            )}
          >
            {f === 'ALL' ? 'All' : f.toLowerCase()}
          </button>
        ))}
      </GlassCard>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <AnimatePresence initial={false}>
            {data.items.map((n, i) => {
              const Icon = iconMap[n.type] ?? Bell
              return (
                <motion.div
                  key={n.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.32, delay: i * 0.03 }}
                >
                  <GlassCard
                    className={cn(
                      'flex gap-3 p-4 transition-colors',
                      !n.isRead ? 'border-primary/30 bg-primary/[0.03]' : '',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        tintMap[n.type] ?? tintMap.SYSTEM,
                      )}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm leading-snug font-semibold">{n.title}</p>
                        <span className="text-muted-foreground shrink-0 text-[11px]">
                          {formatTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-1 text-sm leading-relaxed">{n.body}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <Badge variant="secondary" className="rounded-full text-[10px] capitalize">
                          {n.type.toLowerCase()}
                        </Badge>
                        {!n.isRead ? (
                          <>
                            <span className="bg-primary inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white">
                              New
                            </span>
                            <button
                              type="button"
                              onClick={() => markOneRead(n.id)}
                              className="text-primary text-[11px] font-medium hover:underline"
                            >
                              Mark as read
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </GlassCard>
                </motion.div>
              )
            })}
          </AnimatePresence>

          {data.items.length === 0 ? (
            <GlassCard className="p-10 text-center">
              <Bell className="text-muted-foreground mx-auto h-6 w-6" />
              <p className="text-muted-foreground mt-3 text-sm">
                No notifications in this category. Calm.
              </p>
            </GlassCard>
          ) : null}

          <Pagination page={data.page} totalPages={data.totalPages} />
        </div>

        {/* Pinned announcements */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
        >
          <GlassCard className="p-5">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Pinned announcements
            </p>
            {pinned.length === 0 ? (
              <p className="text-muted-foreground mt-3 text-sm">Nothing pinned right now.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {pinned.map((a) => (
                  <li key={a.id} className="border-border rounded-xl border p-3">
                    <Badge variant="secondary" className="rounded-full text-[10px] capitalize">
                      {a.category.toLowerCase()}
                    </Badge>
                    <p className="mt-2 text-sm leading-snug font-semibold">{a.title}</p>
                    <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{a.body}</p>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-5 border-t pt-4">
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Recently posted
              </p>
              {recent.length === 0 ? (
                <p className="text-muted-foreground mt-3 text-sm">No recent announcements.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {recent.map((a) => (
                    <li key={a.id} className="leading-tight">
                      <p className="text-sm font-medium">{a.title}</p>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {new Date(a.postedAt).toLocaleDateString('en-US', {
                          day: 'numeric',
                          month: 'short',
                        })}{' '}
                        · {a.category.toLowerCase()}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </GlassCard>
        </motion.div>
      </div>
    </div>
  )
}
