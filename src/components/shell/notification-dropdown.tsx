'use client'

import * as React from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Bell,
  CalendarCheck,
  ClipboardCheck,
  Megaphone,
  MessageSquareWarning,
  CalendarRange,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { notifications, type Notification } from '@/lib/mock-data'
import { buttonVariants } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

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

function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  if (diff < 60) return `${Math.floor(diff)}s`
  if (diff < 3600) return `${Math.floor(diff / 60)}m`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`
  return `${Math.floor(diff / 86400)}d`
}

export function NotificationDropdown() {
  const unreadCount = notifications.filter((n) => n.unread).length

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
      <PopoverContent align="end" sideOffset={10} className="w-[360px] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Notifications</p>
            <p className="text-muted-foreground text-xs">{unreadCount} unread</p>
          </div>
          <Link href="/notifications" className="text-primary text-xs font-medium hover:underline">
            View all
          </Link>
        </div>
        <ul className="max-h-[420px] divide-y overflow-y-auto">
          {notifications.slice(0, 6).map((n) => {
            const Icon = iconMap[n.type]
            return (
              <li key={n.id} className="hover:bg-muted/60 flex gap-3 px-4 py-3 transition-colors">
                <span
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                    tintMap[n.type],
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-1 text-sm font-medium">{n.title}</p>
                    <span className="text-muted-foreground shrink-0 text-[11px]">
                      {timeAgo(n.receivedAt)}
                    </span>
                  </div>
                  <p className="text-muted-foreground line-clamp-2 text-xs">{n.body}</p>
                </div>
                {n.unread ? (
                  <span className="bg-primary mt-1.5 h-2 w-2 shrink-0 rounded-full" />
                ) : null}
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
