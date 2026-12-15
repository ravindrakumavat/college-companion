'use client'

import * as React from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Award,
  Bell,
  CalendarCheck,
  ClipboardCheck,
  Megaphone,
  MessageSquareWarning,
  CalendarRange,
  Settings2,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type { NotificationListItem } from '@/lib/student-data'
import { buttonVariants } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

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

function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  if (diff < 60) return `${Math.floor(diff)}s`
  if (diff < 3600) return `${Math.floor(diff / 60)}m`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`
  return `${Math.floor(diff / 86400)}d`
}

export function NotificationDropdown({
  items,
  unreadCount,
}: {
  items: NotificationListItem[]
  unreadCount: number
}) {
  return (
    <Popover>
      <PopoverTrigger
        className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'relative')}
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" />
        <AnimatePresence>
          {unreadCount > 0 ? (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              className="bg-primary absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white shadow-sm"
            >
              {unreadCount}
            </motion.span>
          ) : null}
        </AnimatePresence>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={10} className="w-[min(360px,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Notifications</p>
            <p className="text-muted-foreground text-xs">{unreadCount} unread</p>
          </div>
          <Link href="/notifications" className="text-primary text-xs font-medium hover:underline">
            View all
          </Link>
        </div>
        {items.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-center text-sm">
            No notifications yet.
          </p>
        ) : (
          <ul className="max-h-[420px] divide-y overflow-y-auto">
            {items.slice(0, 6).map((n) => {
              const Icon = iconMap[n.type] ?? Bell
              return (
                <li key={n.id} className="hover:bg-muted/60 flex gap-3 px-4 py-3 transition-colors">
                  <span
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                      tintMap[n.type] ?? tintMap.SYSTEM,
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-1 text-sm font-medium">{n.title}</p>
                      <span className="text-muted-foreground shrink-0 text-[11px]">
                        {timeAgo(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-muted-foreground line-clamp-2 text-xs">{n.body}</p>
                  </div>
                  {!n.isRead ? (
                    <span className="bg-primary mt-1.5 h-2 w-2 shrink-0 rounded-full" />
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
