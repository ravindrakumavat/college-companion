'use client'

import * as React from 'react'
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Bell,
  CalendarCheck,
  CalendarRange,
  CheckCheck,
  ClipboardCheck,
  Megaphone,
  MessageSquareWarning,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { notifications, announcements, type Notification } from '@/lib/mock-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

const filters = ['All', 'Attendance', 'Assignment', 'Exam', 'Announcement', 'Complaint'] as const

const iconMap: Record<Notification['type'], React.ElementType> = {
  attendance: CalendarCheck,
  assignment: ClipboardCheck,
  exam: CalendarRange,
  announcement: Megaphone,
  complaint: MessageSquareWarning,
}

const tintMap: Record<Notification['type'], string> = {
  attendance: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  assignment: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  exam: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  announcement: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
  complaint: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
}

function formatTime(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

export default function NotificationsPage() {
  const [filter, setFilter] = useState<(typeof filters)[number]>('All')
  const [list, setList] = useState(notifications)

  const visible = list.filter((n) => filter === 'All' || n.type === filter.toLowerCase())

  const markAllRead = () => setList((arr) => arr.map((n) => ({ ...n, unread: false })))

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Notification centre"
        title="Stay aware. Stay calm."
        description="Reminders and updates surface here in the same calm tone you set in the app."
        actions={
          <Button variant="outline" size="sm" className="gap-1.5" onClick={markAllRead}>
            <CheckCheck className="h-3.5 w-3.5" /> Mark all read
          </Button>
        }
      />

      <GlassCard className="flex flex-wrap items-center gap-2 p-2.5">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              filter === f
                ? 'bg-primary text-primary-foreground border-primary'
                : 'border-border/60 hover:bg-muted text-muted-foreground',
            )}
          >
            {f}
          </button>
        ))}
      </GlassCard>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <AnimatePresence initial={false}>
            {visible.map((n, i) => {
              const Icon = iconMap[n.type]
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
                      n.unread ? 'border-primary/30 bg-primary/[0.03]' : '',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        tintMap[n.type],
                      )}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm leading-snug font-semibold">{n.title}</p>
                        <span className="text-muted-foreground shrink-0 text-[11px]">
                          {formatTime(n.receivedAt)}
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-1 text-sm leading-relaxed">{n.body}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <Badge variant="secondary" className="rounded-full text-[10px] capitalize">
                          {n.type}
                        </Badge>
                        {n.unread ? (
                          <span className="bg-primary inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white">
                            New
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </GlassCard>
                </motion.div>
              )
            })}
          </AnimatePresence>

          {visible.length === 0 ? (
            <GlassCard className="p-10 text-center">
              <Bell className="text-muted-foreground mx-auto h-6 w-6" />
              <p className="text-muted-foreground mt-3 text-sm">
                No notifications in this category. Calm.
              </p>
            </GlassCard>
          ) : null}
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
            <ul className="mt-3 space-y-3">
              {announcements
                .filter((a) => a.pinned)
                .map((a) => (
                  <li key={a.id} className="border-border/60 rounded-xl border p-3">
                    <Badge variant="secondary" className="rounded-full text-[10px] capitalize">
                      {a.category}
                    </Badge>
                    <p className="mt-2 text-sm leading-snug font-semibold">{a.title}</p>
                    <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{a.body}</p>
                  </li>
                ))}
            </ul>
            <div className="mt-5 border-t pt-4">
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Recently posted
              </p>
              <ul className="mt-3 space-y-3">
                {announcements
                  .filter((a) => !a.pinned)
                  .map((a) => (
                    <li key={a.id} className="leading-tight">
                      <p className="text-sm font-medium">{a.title}</p>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {new Date(a.postedAt).toLocaleDateString('en-US', {
                          day: 'numeric',
                          month: 'short',
                        })}{' '}
                        · {a.category}
                      </p>
                    </li>
                  ))}
              </ul>
            </div>
          </GlassCard>
        </motion.div>
      </div>
    </div>
  )
}
