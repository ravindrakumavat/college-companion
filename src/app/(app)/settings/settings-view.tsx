'use client'

import * as React from 'react'
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import QRCode from 'qrcode'
import {
  Bell,
  CalendarSync,
  Copy,
  Download,
  Globe,
  Lock,
  Monitor,
  Palette,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'

import { authClient } from '@/lib/auth-client'
import {
  getMyCalendarFeedUrl,
  getNotificationPrefs,
  getSecurityStatus,
  regenerateCalendarFeed,
  revokeAllSessions,
  updateNotificationPrefs,
} from '@/lib/actions/auth'
import { endMySupportSession, getMyActiveImpersonation } from '@/lib/actions/platform'
import {
  getMyDataRequests,
  requestAccountDeletion,
  type MyDataRequest,
} from '@/lib/actions/privacy'
import { subscribePush, unsubscribePush } from '@/lib/actions/push'
import {
  DEFAULT_NOTIFICATION_PREFS,
  EMAIL_EVENT_KEYS,
  EMAIL_EVENT_LABELS,
  type NotificationPrefs,
} from '@/lib/notification-prefs'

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

/** VAPID public key (base64url) → the Uint8Array subscribe() wants. */
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replaceAll('-', '+').replaceAll('_', '/')
  const raw = window.atob(base64)
  const output = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i)
  return output
}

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

export function SettingsView({ vapidPublicKey }: { vapidPublicKey: string | null }) {
  const searchParams = useSearchParams()
  const [twoFAOpen, setTwoFAOpen] = useState(() => searchParams.get('setup2fa') === '1')
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [signOutAllOpen, setSignOutAllOpen] = useState(false)
  const [pwd, setPwd] = useState({ current: '', next: '', confirm: '' })
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS)
  // Calendar subscribe feed (C4): students only — null hides the row.
  const [calendarFeedUrl, setCalendarFeedUrl] = useState<string | null>(null)
  const [regeneratingFeed, setRegeneratingFeed] = useState(false)
  const [twoFAEnabled, setTwoFAEnabled] = useState(false)
  const [twoFASetupPassword, setTwoFASetupPassword] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [backupCodes, setBackupCodes] = useState<string[]>([])
  const [otp, setOtp] = useState('')
  // An active support session (S1): someone from the platform team is
  // signed in as this user. The user can end it from here — their own
  // sessions are untouched.
  const [dataRequests, setDataRequests] = useState<MyDataRequest[]>([])
  const [exporting, setExporting] = useState(false)
  const [supportSession, setSupportSession] = useState<{
    id: string
    superAdminName: string
    reason: string
    expiresAt: string
  } | null>(null)

  // Load the persisted notification preferences and 2FA status. The 2FA
  // dialog auto-opens when the app layout sends staff/admin here
  // (?setup2fa=1) — via the useState initialiser above.
  React.useEffect(() => {
    getNotificationPrefs()
      .then(setPrefs)
      .catch(() => undefined)
    getSecurityStatus()
      .then((s) => setTwoFAEnabled(s.twoFactorEnabled))
      .catch(() => undefined)
    getMyActiveImpersonation()
      .then((s) => setSupportSession(s))
      .catch(() => undefined)
    getMyCalendarFeedUrl()
      .then(setCalendarFeedUrl)
      .catch(() => undefined)
    getMyDataRequests()
      .then(setDataRequests)
      .catch(() => undefined)
  }, [])

  const savePrefs = async (next: NotificationPrefs) => {
    setPrefs(next)
    const result = await updateNotificationPrefs(next).catch(() => ({ ok: false }))
    if (!result.ok) toast.error('Could not save that preference. Try again.')
  }

  // Web push on this device (C3). The service worker registers only
  // when the user taps Enable — never on page load, never an
  // auto-prompt. vapidPublicKey null (unconfigured) hides the rows.
  type PushDeviceState = 'loading' | 'unsupported' | 'denied' | 'subscribed' | 'unsubscribed'
  const [pushDevice, setPushDevice] = useState<PushDeviceState>(() => {
    if (typeof window === 'undefined' || !vapidPublicKey) return 'loading'
    if (
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      !('Notification' in window)
    ) {
      return 'unsupported'
    }
    if (Notification.permission === 'denied') return 'denied'
    return 'loading'
  })
  const [pushBusy, setPushBusy] = useState(false)

  React.useEffect(() => {
    if (!vapidPublicKey || pushDevice !== 'loading') return
    navigator.serviceWorker
      .getRegistration()
      .then((registration) => registration?.pushManager.getSubscription())
      .then((subscription) => setPushDevice(subscription ? 'subscribed' : 'unsubscribed'))
      .catch(() => setPushDevice('unsubscribed'))
    // Mount-only: resolves the initial 'loading' state; later
    // transitions are driven by the Enable/Disable handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vapidPublicKey])

  const enablePushOnDevice = async () => {
    if (!vapidPublicKey) return
    setPushBusy(true)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setPushDevice(permission === 'denied' ? 'denied' : 'unsubscribed')
        toast.error('Notifications are blocked for this site in your browser settings.')
        return
      }
      const registration = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      })
      const result = await subscribePush(subscription.toJSON())
      if (!result.ok) {
        await subscription.unsubscribe().catch(() => undefined)
        toast.error(result.message)
        return
      }
      // Enabling a device also clears any account-level push-off
      // left over from the old master switch.
      if (!prefs.push) void savePrefs({ ...prefs, push: true })
      setPushDevice('subscribed')
      toast.success(result.message)
    } catch {
      toast.error('Could not enable push notifications on this device.')
    } finally {
      setPushBusy(false)
    }
  }

  const disablePushOnDevice = async () => {
    setPushBusy(true)
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) {
        await unsubscribePush({ endpoint: subscription.endpoint }).catch(() => undefined)
        await subscription.unsubscribe().catch(() => undefined)
      }
      setPushDevice('unsubscribed')
      toast.success('Push notifications disabled on this device.')
    } catch {
      toast.error('Could not disable push notifications on this device.')
    } finally {
      setPushBusy(false)
    }
  }

  const startTwoFASetup = async () => {
    const { data, error } = await authClient.twoFactor.enable({
      password: twoFASetupPassword,
    })
    if (error || !data) {
      toast.error('Wrong password. Two-factor setup needs your current password.')
      return
    }
    if (data.method !== 'totp') {
      toast.error('Two-factor setup is not available right now. Try again later.')
      return
    }
    const url = await QRCode.toDataURL(data.totpURI)
    setQrDataUrl(url)
    setBackupCodes(data.backupCodes)
  }

  const confirmTwoFA = async () => {
    const { error } = await authClient.twoFactor.verifyTotp({ code: otp })
    if (error) {
      toast.error('That code did not work. Try again.')
      return
    }
    setTwoFAEnabled(true)
    setTwoFAOpen(false)
    setQrDataUrl('')
    setBackupCodes([])
    setOtp('')
    toast.success('Two-factor authentication enabled.')
  }

  const disableTwoFA = async () => {
    const { error } = await authClient.twoFactor.disable({
      password: twoFASetupPassword,
    })
    if (error) {
      // The server blocks disabling 2FA for staff/admin roles (403);
      // surface its message instead of blaming the password.
      toast.error(error.message ?? 'Wrong password. Could not disable two-factor authentication.')
      return
    }
    setTwoFAEnabled(false)
    setTwoFAOpen(false)
    toast.success('Two-factor authentication disabled.')
  }

  const confirmPassword = async () => {
    if (!pwd.current || pwd.next.length < 8) {
      toast.error('New password must be at least 8 characters.')
      return
    }
    if (pwd.next !== pwd.confirm) {
      toast.error('New password and confirmation do not match.')
      return
    }
    const { error } = await authClient.changePassword({
      currentPassword: pwd.current,
      newPassword: pwd.next,
      revokeOtherSessions: true,
    })
    if (error) {
      toast.error('Current password is incorrect.')
      return
    }
    setPwd({ current: '', next: '', confirm: '' })
    setPasswordOpen(false)
    toast.success('Password updated. Other devices have been signed out.')
  }

  const confirmDeleteRequest = async () => {
    const result = await requestAccountDeletion().catch(() => ({
      ok: false,
      message: 'Could not send the request. Try again later.',
    }))
    setDeleteOpen(false)
    if (!result.ok) {
      toast.error(result.message)
      return
    }
    toast.success(result.message)
    getMyDataRequests()
      .then(setDataRequests)
      .catch(() => undefined)
  }

  // Self-serve export (D3): one JSON download per 24h, own data only.
  const downloadExport = async () => {
    setExporting(true)
    try {
      const response = await fetch('/api/me/export')
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null
        toast.error(body?.error ?? 'Could not export your data. Try again later.')
        return
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'college-companion-export.json'
      link.click()
      URL.revokeObjectURL(url)
      toast.success('Your data export has downloaded.')
      getMyDataRequests()
        .then(setDataRequests)
        .catch(() => undefined)
    } catch {
      toast.error('Could not export your data. Try again later.')
    } finally {
      setExporting(false)
    }
  }

  const confirmSignOutEverywhere = async () => {
    const result = await revokeAllSessions().catch(() => ({ ok: false }))
    setSignOutAllOpen(false)
    if (!result.ok) {
      toast.error('Could not sign out everywhere. Try again.')
      return
    }
    // The revoke deletes the sessions in the database, but the browser
    // still holds its session cookie — and the proxy redirects /login to
    // /dashboard whenever that cookie is present, while the app layout
    // rejects the dead session and redirects back to /login. Without
    // clearing the cookie here, the user is stuck in that loop on a blank
    // page. authClient.signOut() hits better-auth's /sign-out endpoint,
    // which unconditionally deletes the session cookie even though the
    // database session is already gone, and clears the client cache.
    await authClient.signOut().catch(() => undefined)
    // Full reload (not router.push): drops any stale client session state
    // so /login renders the sign-in form.
    window.location.href = '/login'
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

            {vapidPublicKey ? (
              <>
                <Row
                  icon={Bell}
                  title="Push notifications on this device"
                  description={
                    pushDevice === 'subscribed'
                      ? 'On — this device gets push notifications for the events below.'
                      : pushDevice === 'denied'
                        ? 'Blocked in your browser settings. Allow notifications for this site, then enable here.'
                        : pushDevice === 'unsupported'
                          ? 'This browser does not support web push.'
                          : 'Get complaint replies and announcements on this device, even when the app is closed.'
                  }
                >
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={
                      pushBusy ||
                      pushDevice === 'loading' ||
                      pushDevice === 'unsupported' ||
                      pushDevice === 'denied'
                    }
                    onClick={() =>
                      void (pushDevice === 'subscribed'
                        ? disablePushOnDevice()
                        : enablePushOnDevice())
                    }
                  >
                    {pushBusy ? 'Working…' : pushDevice === 'subscribed' ? 'Disable' : 'Enable'}
                  </Button>
                </Row>

                {EMAIL_EVENT_KEYS.map((key) => (
                  <Row
                    key={`push-${key}`}
                    icon={Bell}
                    title={`Push — ${EMAIL_EVENT_LABELS[key].title.toLowerCase()}`}
                    description={EMAIL_EVENT_LABELS[key].description}
                  >
                    <Switch
                      checked={prefs.pushEvents[key]}
                      onCheckedChange={(v) => {
                        const next = { ...prefs, pushEvents: { ...prefs.pushEvents, [key]: v } }
                        void savePrefs(next)
                        toast.success(
                          v
                            ? `${EMAIL_EVENT_LABELS[key].title} push on`
                            : `${EMAIL_EVENT_LABELS[key].title} push off`,
                        )
                      }}
                    />
                  </Row>
                ))}
              </>
            ) : null}

            <Row
              icon={Bell}
              title="Daily digest email"
              description="Notification emails arrive as one daily digest at 8 AM instead of immediately."
            >
              <Switch
                checked={prefs.dailySummary}
                onCheckedChange={(v) => {
                  const next = { ...prefs, dailySummary: v }
                  void savePrefs(next)
                  toast.success(
                    v
                      ? 'Email will arrive as a daily digest at 8 AM'
                      : 'Email will arrive immediately',
                  )
                }}
              />
            </Row>

            {EMAIL_EVENT_KEYS.map((key) => (
              <Row
                key={key}
                icon={Bell}
                title={`Email — ${EMAIL_EVENT_LABELS[key].title.toLowerCase()}`}
                description={EMAIL_EVENT_LABELS[key].description}
              >
                <Switch
                  checked={prefs.email[key]}
                  onCheckedChange={(v) => {
                    const next = { ...prefs, email: { ...prefs.email, [key]: v } }
                    void savePrefs(next)
                    toast.success(
                      v
                        ? `${EMAIL_EVENT_LABELS[key].title} email on`
                        : `${EMAIL_EVENT_LABELS[key].title} email off`,
                    )
                  }}
                />
              </Row>
            ))}

            {calendarFeedUrl ? (
              <Row
                icon={CalendarSync}
                title="Calendar subscribe link"
                description="Paste this into Google or Outlook Calendar (add by URL) and your timetable stays in sync. Anyone with the link can see your timetable — regenerate it if you shared it by mistake; the old link stops working immediately."
              >
                <div className="flex w-72 flex-col gap-2">
                  <Input
                    readOnly
                    value={calendarFeedUrl}
                    aria-label="Calendar subscribe link"
                    className="font-mono text-xs"
                    onFocus={(e) => e.target.select()}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => {
                        void navigator.clipboard
                          .writeText(calendarFeedUrl)
                          .then(() => toast.success('Calendar link copied.'))
                          .catch(() => toast.error('Could not copy — select the link manually.'))
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy link
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={regeneratingFeed}
                      onClick={() => {
                        setRegeneratingFeed(true)
                        void regenerateCalendarFeed()
                          .then((result) => {
                            if (result.ok && result.url) {
                              setCalendarFeedUrl(result.url)
                              toast.success(result.message)
                            } else {
                              toast.error(result.message)
                            }
                          })
                          .catch(() =>
                            toast.error('Could not regenerate the calendar link. Try again.'),
                          )
                          .finally(() => setRegeneratingFeed(false))
                      }}
                    >
                      {regeneratingFeed ? 'Regenerating…' : 'Regenerate'}
                    </Button>
                  </div>
                </div>
              </Row>
            ) : null}

            <Row
              icon={Globe}
              title="Language"
              description="Companion is currently English-only. More languages soon."
            >
              <Select
                defaultValue="en"
                items={{ en: 'English', hi: 'हिन्दी (soon)', mr: 'मराठी (soon)' }}
              >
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
              <Select
                defaultValue="ist"
                items={{
                  ist: 'India · IST (UTC+5:30)',
                  utc: 'UTC',
                  sgt: 'Singapore (UTC+8)',
                }}
              >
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
              description={
                twoFAEnabled
                  ? 'On — your authenticator app is required at sign in.'
                  : 'Add an extra layer of security with TOTP codes. Required for staff and admin roles.'
              }
            >
              <Button variant="outline" size="sm" onClick={() => setTwoFAOpen(true)}>
                {twoFAEnabled ? 'Manage' : 'Set up'}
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

            <Row
              icon={Lock}
              title="Sign out everywhere"
              description="Revoke all of your sessions, including this one. Use it if you signed in on a device you no longer trust."
            >
              <Button variant="outline" size="sm" onClick={() => setSignOutAllOpen(true)}>
                Sign out everywhere
              </Button>
            </Row>

            {/* Support session (S1): only when one is active. Ending it
            stops the platform team's session — yours stays signed in. */}
            {supportSession ? (
              <Row
                icon={ShieldCheck}
                title="Support session active"
                description={`Someone from the College Companion team (${supportSession.superAdminName}) is signed in as you to help with a problem: "${supportSession.reason}". It ends automatically at ${new Date(supportSession.expiresAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} — or you can end it now. Your own sessions are not affected.`}
              >
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void endMySupportSession()
                      .then((result) => {
                        if (result.ok) {
                          toast.success(result.message)
                          setSupportSession(null)
                        } else {
                          toast.error(result.message)
                        }
                      })
                      .catch(() => toast.error('Could not end the support session — try again.'))
                  }}
                >
                  End support session
                </Button>
              </Row>
            ) : null}
          </GlassCard>

          <div className="mt-4">
            <GlassCard className="p-5">
              <p className="text-xs font-semibold tracking-wide uppercase">Your data</p>
              <h3 className="mt-1 text-base font-semibold">Export or delete your data</h3>
              <p className="text-muted-foreground mt-1 max-w-xl text-sm">
                Download a JSON copy of your own records (profile, attendance, released grades,
                submissions, complaints) once a day. Deletion is a governed request: a college admin
                reviews it, and on fulfilment your identity is anonymised and sign-in revoked —
                attendance, grade and complaint records are preserved without your identity, as your
                college&apos;s academic records.
              </p>
              {dataRequests.length > 0 ? (
                <ul className="text-muted-foreground mt-3 space-y-1 text-xs">
                  {dataRequests.slice(0, 3).map((r) => (
                    <li key={r.id}>
                      {r.type === 'EXPORT' ? 'Data export' : 'Deletion request'} —{' '}
                      {r.status.toLowerCase()} · {new Date(r.createdAt).toLocaleDateString('en-IN')}
                      {r.decisionReason ? ` · ${r.decisionReason}` : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
              <Separator className="my-4" />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void downloadExport()}
                  disabled={exporting}
                >
                  <Download className="h-4 w-4" />
                  {exporting ? 'Preparing…' : 'Download my data'}
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
                  Request account deletion
                </Button>
              </div>
            </GlassCard>
          </div>
        </motion.div>
      </div>

      {/* 2FA setup */}
      <Dialog open={twoFAOpen} onOpenChange={setTwoFAOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Two-factor authentication</DialogTitle>
            <DialogDescription>
              {twoFAEnabled
                ? 'Two-factor authentication is on. Disable it with your current password.'
                : 'Confirm your password, then scan the QR code in your authenticator app and enter the 6-digit code.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4">
            <div className="w-full">
              <Label htmlFor="twofa-password">Current password</Label>
              <Input
                id="twofa-password"
                type="password"
                className="mt-1.5"
                value={twoFASetupPassword}
                onChange={(e) => setTwoFASetupPassword(e.target.value)}
              />
            </div>
            {!twoFAEnabled && !qrDataUrl ? (
              <Button onClick={() => void startTwoFASetup()} disabled={!twoFASetupPassword}>
                Generate QR code
              </Button>
            ) : null}
            {!twoFAEnabled && qrDataUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrDataUrl}
                  alt="QR code for your authenticator app"
                  className="h-40 w-40"
                />
                {backupCodes.length > 0 ? (
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    Save these backup codes somewhere safe — each works once if you lose your
                    authenticator app:{' '}
                    <span className="text-foreground font-mono break-all">
                      {backupCodes.join(', ')}
                    </span>
                  </p>
                ) : null}
                <div className="w-full">
                  <Label htmlFor="otp">6-digit code</Label>
                  <Input
                    id="otp"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    className="mt-1.5 text-center font-mono tracking-[0.5em]"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                  />
                </div>
              </>
            ) : null}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            {twoFAEnabled ? (
              <Button
                variant="destructive"
                onClick={() => void disableTwoFA()}
                disabled={!twoFASetupPassword}
              >
                Disable 2FA
              </Button>
            ) : qrDataUrl ? (
              <Button onClick={() => void confirmTwoFA()} disabled={otp.length !== 6}>
                Activate
              </Button>
            ) : null}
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

      {/* Delete account — governed request, never an instant delete */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Request account deletion?"
        description="This sends a deletion request to your college admin, who reviews it before anything happens. If fulfilled, your identity is anonymised and sign-in revoked; attendance, grade and complaint records are preserved without your identity."
        confirmLabel="Send deletion request"
        destructive
        onConfirm={() => void confirmDeleteRequest()}
      />

      {/* Sign out everywhere — revokes every session including this one */}
      <ConfirmDialog
        open={signOutAllOpen}
        onOpenChange={setSignOutAllOpen}
        title="Sign out on all devices?"
        description="Every session for your account will be revoked, including this one. You will need to sign in again everywhere."
        confirmLabel="Sign out everywhere"
        destructive
        onConfirm={() => void confirmSignOutEverywhere()}
      />
    </div>
  )
}
