'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, Lock, Mail, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'

import { authClient } from '@/lib/auth-client'
import {
  SESSION_EXPIRED_PARAM,
  SESSION_EXPIRED_VALUE,
  SUSPENDED_PARAM,
  SUSPENDED_VALUE,
} from '@/lib/session-flag'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

function errorMessage(error: { status?: number; code?: string; message?: string }): string {
  if (error.status === 423 || error.code === 'ACCOUNT_LOCKED') {
    return 'Account locked after too many failed attempts. Try again in about 15 minutes.'
  }
  if (error.code === 'MULTIPLE_ACCOUNTS') {
    return 'This email exists at more than one college. Contact your college admin to sign in.'
  }
  if (error.code === 'ACCOUNT_DEACTIVATED') {
    return 'This account has been deactivated. Contact your college admin.'
  }
  if (error.code === 'COLLEGE_SUSPENDED') {
    return "Your college's access is suspended — contact support."
  }
  if (error.code === 'EMAIL_NOT_VERIFIED') {
    return 'Email not verified yet — check your inbox for the verification link.'
  }
  if (error.status === 401) {
    return 'Invalid email or password.'
  }
  return error.message ?? 'Something went wrong. Try again.'
}

export function LoginForm({ sso }: { sso: { google: boolean; microsoft: boolean } }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = React.useState('aarav.mehta@vesit.edu.in')
  const [password, setPassword] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [needsVerification, setNeedsVerification] = React.useState(false)
  const [totpStep, setTotpStep] = React.useState(false)
  const [code, setCode] = React.useState('')
  const [useBackupCode, setUseBackupCode] = React.useState(false)

  React.useEffect(() => {
    if (searchParams.get('verified') === '1') {
      toast.success('Email verified — you can sign in now.')
    }
    if (searchParams.get('reset') === '1') {
      toast.success('Password updated — sign in with your new password.')
    }
    if (searchParams.get(SESSION_EXPIRED_PARAM) === SESSION_EXPIRED_VALUE) {
      toast.info('Your session expired — sign in again.')
    }
    if (searchParams.get(SUSPENDED_PARAM) === SUSPENDED_VALUE) {
      toast.info("Your college's access is suspended — contact support.")
    }
    if (searchParams.get('sso') === 'failed') {
      toast.error(
        'SSO sign-in was refused. Your college account must already exist and be activated — or sign in with your college email and password.',
      )
    }
  }, [searchParams])

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    setNeedsVerification(false)
    const { data, error } = await authClient.signIn.email({
      email,
      password,
      callbackURL: searchParams.get('next') ?? '/dashboard',
    })
    setLoading(false)
    if (error) {
      if (error.code === 'EMAIL_NOT_VERIFIED') setNeedsVerification(true)
      toast.error(errorMessage(error))
      return
    }
    // The server returns twoFactorRedirect when the account has 2FA on;
    // the client SDK's sign-in type does not declare the field, so read it
    // defensively (verified in the two-factor plugin source).
    if ((data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
      setTotpStep(true)
      return
    }
    toast.success('Welcome back!')
    router.push(searchParams.get('next') ?? '/dashboard')
    router.refresh()
  }

  const onTotp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    const result = useBackupCode
      ? await authClient.twoFactor.verifyBackupCode({ code })
      : await authClient.twoFactor.verifyTotp({ code })
    setLoading(false)
    if (result.error) {
      toast.error('That code did not work. Try again.')
      return
    }
    toast.success('Welcome back!')
    router.push(searchParams.get('next') ?? '/dashboard')
    router.refresh()
  }

  // SSO (Phase 3, C4): buttons render only for providers the server
  // reports as configured. Sign-in is fail-closed server-side — an SSO
  // identity with no existing college account is refused, never
  // registered (see src/lib/auth.ts).
  const onSso = async (provider: 'google' | 'microsoft') => {
    setLoading(true)
    const { error } = await authClient.signIn.social({
      provider,
      callbackURL: searchParams.get('next') ?? '/dashboard',
      errorCallbackURL: '/login?sso=failed',
    })
    if (error) {
      setLoading(false)
      toast.error('SSO sign-in could not start. Use your college email and password.')
    }
    // On success the browser is redirected to the provider.
  }

  const resendVerification = async () => {
    const { error } = await authClient.sendVerificationEmail({
      email,
      callbackURL: '/login?verified=1',
    })
    if (error) {
      toast.error('Could not send the verification email. Try again later.')
      return
    }
    toast.success('Verification email sent — check your inbox.')
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 32, mass: 1 }}
      className="w-full max-w-[520px]"
    >
      <div className="animate-rise border-border bg-card shadow-float relative overflow-hidden rounded-3xl border p-8 sm:p-10">
        <div className="relative">
          <div className="space-y-1.5">
            <p className="text-primary text-xs font-semibold tracking-widest uppercase">
              Welcome back
            </p>
            <h1 className="text-[32px] leading-tight font-semibold tracking-[-0.03em]">
              Sign in to your campus
            </h1>
            <p className="text-muted-foreground text-sm">Use your college email and password.</p>
          </div>

          {totpStep ? (
            <form onSubmit={onTotp} className="mt-6 space-y-3.5">
              <div className="grid gap-1.5">
                <Label htmlFor="code">{useBackupCode ? 'Backup code' : 'Authenticator code'}</Label>
                <div className="relative">
                  <ShieldCheck className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                  <Input
                    id="code"
                    inputMode="numeric"
                    required
                    autoComplete="one-time-code"
                    placeholder={useBackupCode ? 'XXXX-XXXX' : '123456'}
                    className="pl-9 text-center font-mono tracking-[0.4em]"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </div>
                <p className="text-muted-foreground text-xs">
                  Enter the 6-digit code from your authenticator app
                  {useBackupCode ? ' or a backup code.' : '.'}
                </p>
              </div>
              <Button
                type="submit"
                className="mt-2 h-12 w-full gap-1.5 rounded-xl text-base"
                disabled={loading}
              >
                {loading ? 'Verifying…' : 'Verify and sign in'}
                {!loading ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
              <button
                type="button"
                className="text-primary mx-auto block text-xs hover:underline"
                onClick={() => {
                  setUseBackupCode((v) => !v)
                  setCode('')
                }}
              >
                {useBackupCode ? 'Use an authenticator code instead' : 'Use a backup code instead'}
              </button>
            </form>
          ) : (
            <form onSubmit={onSubmit} className="mt-6 space-y-3.5">
              <div className="grid gap-1.5">
                <Label htmlFor="email">College email</Label>
                <div className="relative">
                  <Mail className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                  <Input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link href="/forgot-password" className="text-primary text-xs hover:underline">
                    Forgot?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                  <Input
                    id="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    className="pl-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </div>

              <Button
                type="submit"
                className="mt-2 h-12 w-full gap-1.5 rounded-xl text-base"
                disabled={loading}
              >
                {loading ? 'Signing in…' : 'Sign in'}
                {!loading ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
            </form>
          )}

          {!totpStep && (sso.google || sso.microsoft) ? (
            <div className="mt-5 space-y-2.5">
              <div className="flex items-center gap-3" aria-hidden>
                <span className="bg-border h-px flex-1" />
                <span className="text-muted-foreground text-xs">or</span>
                <span className="bg-border h-px flex-1" />
              </div>
              {sso.google ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={loading}
                  onClick={() => void onSso('google')}
                >
                  Continue with Google
                </Button>
              ) : null}
              {sso.microsoft ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={loading}
                  onClick={() => void onSso('microsoft')}
                >
                  Continue with Microsoft
                </Button>
              ) : null}
            </div>
          ) : null}

          {needsVerification ? (
            <p className="text-muted-foreground mt-5 text-center text-sm">
              Didn&apos;t get the email?{' '}
              <button
                onClick={resendVerification}
                className="text-primary font-medium hover:underline"
              >
                Send it again
              </button>
            </p>
          ) : null}

          <p className="text-muted-foreground mt-5 text-center text-sm">
            New here? Accounts are created by your college admin —{' '}
            <Link href="/register" className="text-primary font-medium hover:underline">
              how it works
            </Link>
          </p>
          <p className="text-muted-foreground mt-3 text-center text-xs">
            <Link href="/privacy" className="hover:underline">
              Privacy policy
            </Link>
            {' · '}
            <Link href="/terms" className="hover:underline">
              Terms of use
            </Link>
          </p>
        </div>
      </div>
    </motion.div>
  )
}
