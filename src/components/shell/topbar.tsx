'use client'

import * as React from 'react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search, Menu, X, Sparkles } from 'lucide-react'

import { cn } from '@/lib/utils'
import { authClient } from '@/lib/auth-client'
import type { NotificationListItem, ShellData } from '@/lib/student-data'
import { Button, buttonVariants } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ModeToggle } from '@/components/mode-toggle'
import { NotificationDropdown } from './notification-dropdown'
import { AppSidebar } from './app-sidebar'
import { useCompanion } from './companion-provider'

export function Topbar({
  shell,
  notifications,
}: {
  shell: ShellData
  notifications: { items: NotificationListItem[]; unreadCount: number }
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const companion = useCompanion()

  const signOut = async () => {
    await authClient.signOut()
    router.push('/login')
    router.refresh()
  }

  return (
    <>
      <header className="border-border/60 bg-background/80 sticky top-0 z-30 border-b backdrop-blur-xl">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>

          <div className="relative hidden max-w-xl flex-1 md:block">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search subjects, assignments, complaints…"
              aria-label="Search subjects, assignments, complaints"
              className="bg-muted/40 focus:border-primary/40 focus:ring-primary/20 h-10 w-full rounded-xl border border-transparent pr-3 pl-9 text-sm transition-colors outline-none focus:bg-transparent focus:ring-2"
            />
            <kbd className="border-border bg-background text-muted-foreground absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-flex">
              ⌘K
            </kbd>
          </div>

          <div className="flex flex-1 items-center justify-end gap-2 md:flex-none">
            <Button
              variant="outline"
              size="sm"
              onClick={() => companion.setOpen(true)}
              className="hidden gap-1.5 sm:inline-flex"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask Companion
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => companion.setOpen(true)}
              aria-label="Ask Companion"
              className="sm:hidden"
            >
              <Sparkles className="h-4 w-4" />
            </Button>
            <ModeToggle />
            <NotificationDropdown
              items={notifications.items}
              unreadCount={notifications.unreadCount}
            />
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'icon' }),
                  'overflow-hidden p-0',
                )}
                aria-label="Account menu"
              >
                <Avatar className="h-full w-full rounded-none">
                  <AvatarFallback className="bg-primary/10 text-primary rounded-none text-xs font-semibold">
                    {shell.initials}
                  </AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>My account</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push('/profile')}>Profile</DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push('/settings')}>
                  Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void signOut()}>Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div className="bg-sidebar absolute inset-y-0 left-0 flex w-72 flex-col shadow-2xl">
            <button
              onClick={() => setOpen(false)}
              className="hover:bg-muted absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-md"
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </button>
            <AppSidebar shell={shell} className="w-full" onNavigate={() => setOpen(false)} />
          </div>
        </div>
      ) : null}
    </>
  )
}
