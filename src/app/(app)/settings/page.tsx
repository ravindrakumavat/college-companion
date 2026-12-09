'use client'

import * as React from 'react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { Bell, Globe, Lock, Monitor, Palette, ShieldCheck, Sparkles } from 'lucide-react'

import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { ModeToggle } from '@/components/mode-toggle'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

function Row({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: React.ElementType
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-4">
      <div className="flex gap-3">
        <span className="bg-primary/10 text-primary mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
          <Icon className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-muted-foreground mt-0.5 max-w-md text-xs leading-relaxed">
            {description}
          </p>
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export default function SettingsPage() {
  const router = useRouter()
  const [twoFAOpen, setTwoFAOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [pwd, setPwd] = useState({ current: '', next: '', confirm: '' })

  const confirmPassword = () => {
    if (!pwd.current || pwd.next.length < 8) {
      toast.error('New password must be at least 8 characters.')
      return
    }
    if (pwd.next !== pwd.confirm) {
      toast.error('New password and confirmation do not match.')
      return
    }
    setPwd({ current: '', next: '', confirm: '' })
    setPasswordOpen(false)
    toast.success('Password updated. Please sign in again next time.')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Settings"
        title="Make Companion yours"
        description="Theme, notifications, account security and more — all in one calm panel."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Sidebar nav */}
        <motion.aside
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="lg:col-span-1"
        >
          <GlassCard className="p-3">
            <nav className="text-sm">
              {[
                { icon: Palette, label: 'Appearance', active: true },
                { icon: Bell, label: 'Notifications' },
                { icon: Lock, label: 'Account & security' },
                { icon: Globe, label: 'Language & region' },
                { icon: Sparkles, label: 'Companion AI' },
              ].map((it) => (
                <button
                  key={it.label}
                  className={`group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    it.active
                      ? 'bg-primary/10 text-primary'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <it.icon className="h-4 w-4" />
                  <span>{it.label}</span>
                </button>
              ))}
            </nav>
          </GlassCard>
        </motion.aside>

        {/* Settings panel */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="lg:col-span-2"
        >
          <GlassCard className="divide-border/60 divide-y px-5 py-2 sm:px-6">
            <Row
              icon={Monitor}
              title="Theme"
              description="Pick light, dark or follow your system. Affects every page."
            >
              <ModeToggle />
            </Row>

            <Row
              icon={Palette}
              title="Reduced motion"
              description="Tones down animations across the app for calmer browsing."
            >
              <Switch
                defaultChecked={false}
                onCheckedChange={(v) =>
                  toast.success(v ? 'Reduced motion enabled' : 'Reduced motion disabled')
                }
              />
            </Row>

            <Row
              icon={Bell}
              title="Notifications"
              description="Get reminders for low attendance, deadlines and complaint replies."
            >
              <Switch
                defaultChecked
                onCheckedChange={(v) =>
                  toast.success(v ? 'Push notifications on' : 'Push notifications off')
                }
              />
            </Row>

            <Row
              icon={Bell}
              title="Daily summary email"
              description="One short email at 8 AM with your day’s schedule and tasks."
            >
              <Switch
                defaultChecked={false}
                onCheckedChange={(v) =>
                  toast.success(
                    v
                      ? 'You will receive a daily summary at 8 AM'
                      : 'Daily summary email cancelled',
                  )
                }
              />
            </Row>

            <Row
              icon={Globe}
              title="Language"
              description="Companion is currently English-only. More languages soon."
            >
              <Select defaultValue="en">
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="hi">हिन्दी (soon)</SelectItem>
                  <SelectItem value="mr">मराठी (soon)</SelectItem>
                </SelectContent>
              </Select>
            </Row>

            <Row
              icon={Globe}
              title="Time zone"
              description="Used for deadlines, exam alerts and timetable."
            >
              <Select defaultValue="ist">
                <SelectTrigger className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ist">India · IST (UTC+5:30)</SelectItem>
                  <SelectItem value="utc">UTC</SelectItem>
                  <SelectItem value="sgt">Singapore (UTC+8)</SelectItem>
                </SelectContent>
              </Select>
            </Row>

            <Row
              icon={ShieldCheck}
              title="Two-factor authentication"
              description="Add an extra layer of security with TOTP codes."
            >
              <Button variant="outline" size="sm" onClick={() => setTwoFAOpen(true)}>
                Set up
              </Button>
            </Row>

            <Row
              icon={Lock}
              title="Change password"
              description="Update the password used to sign in to Companion."
            >
              <Button variant="outline" size="sm" onClick={() => setPasswordOpen(true)}>
                Change
              </Button>
            </Row>
          </GlassCard>

          <div className="mt-4">
            <GlassCard className="border-rose-400/30 bg-rose-500/[0.04] p-5">
              <p className="text-xs font-semibold tracking-wide text-rose-600 uppercase dark:text-rose-400">
                Danger zone
              </p>
              <h3 className="mt-1 text-base font-semibold">Delete account</h3>
              <p className="text-muted-foreground mt-1 max-w-xl text-sm">
                Permanently remove your Companion account and any data your college has not
                officially recorded elsewhere. This action cannot be undone.
              </p>
              <Separator className="my-4" />
              <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
                Delete my account
              </Button>
            </GlassCard>
          </div>
        </motion.div>
      </div>

      {/* 2FA setup */}
      <Dialog open={twoFAOpen} onOpenChange={setTwoFAOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Set up two-factor authentication</DialogTitle>
            <DialogDescription>
              Scan the QR code in your authenticator app and enter the 6-digit code below.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4">
            <div className="bg-foreground/5 grid h-40 w-40 grid-cols-8 grid-rows-8 gap-0.5 rounded-xl p-3">
              {Array.from({ length: 64 }).map((_, i) => (
                <span
                  key={i}
                  className={
                    (i * 7 + i * i) % 3 === 0 ? 'bg-foreground rounded-[1px]' : 'bg-transparent'
                  }
                />
              ))}
            </div>
            <div className="w-full">
              <Label htmlFor="otp">6-digit code</Label>
              <Input
                id="otp"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                className="mt-1.5 text-center font-mono tracking-[0.5em]"
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              onClick={() => {
                setTwoFAOpen(false)
                toast.success('Two-factor authentication enabled.')
              }}
            >
              Activate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Change password */}
      <Dialog open={passwordOpen} onOpenChange={setPasswordOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change password</DialogTitle>
            <DialogDescription>
              Use at least 8 characters with a mix of letters and numbers.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label htmlFor="cur">Current password</Label>
              <Input
                id="cur"
                type="password"
                value={pwd.current}
                onChange={(e) => setPwd((p) => ({ ...p, current: e.target.value }))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new">New password</Label>
              <Input
                id="new"
                type="password"
                value={pwd.next}
                onChange={(e) => setPwd((p) => ({ ...p, next: e.target.value }))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="conf">Confirm new password</Label>
              <Input
                id="conf"
                type="password"
                value={pwd.confirm}
                onChange={(e) => setPwd((p) => ({ ...p, confirm: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button onClick={confirmPassword}>Update password</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete account */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete your Companion account?"
        description="This permanently removes your settings, draft complaints and uploaded notes. Academic records held by your college are not affected."
        confirmLabel="Delete forever"
        destructive
        onConfirm={() => {
          toast.success('Account scheduled for deletion. You have been signed out.')
          router.push('/')
        }}
      />
    </div>
  )
}
