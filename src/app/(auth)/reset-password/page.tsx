'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, Lock } from 'lucide-react'
import { toast } from 'sonner'

import { authClient } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

// Reset password (Phase 1). Reached from the emailed link:
// /reset-password/<token>. If the token is missing or invalid, the page
// says so instead of showing a form that cannot work.
export default function ResetPasswordPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const tokenError = searchParams.get('error')
  const [password, setPassword] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [loading, setLoading] = React.useState(false)

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (password !== confirm) {
      toast.error('Passwords do not match.')
      return
    }
    if (password.length < 8) {
      toast.error('Use at least 8 characters.')
      return
    }
    setLoading(true)
    const { error } = await authClient.resetPassword({ newPassword: password, token })
    setLoading(false)
    if (error) {
      toast.error('This reset link is invalid or has expired. Request a new one.')
      return
    }
    router.push('/login?reset=1')
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="w-full max-w-md"
    >
      <div className="border-border/60 bg-background/70 supports-[backdrop-filter]:bg-background/60 relative overflow-hidden rounded-3xl border p-7 shadow-2xl backdrop-blur-2xl sm:p-8">
        <div className="from-primary/15 absolute -top-24 -right-24 h-48 w-48 rounded-full bg-gradient-to-br to-transparent blur-3xl" />
        <div className="relative">
          <div className="space-y-1.5">
            <p className="text-primary text-xs font-semibold tracking-widest uppercase">
              Reset your password
            </p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Set a new password
            </h1>
            <p className="text-muted-foreground text-sm">
              Choose a password of at least 8 characters.
            </p>
          </div>

          {!token || tokenError ? (
            <div className="mt-6 space-y-4">
              <p className="text-sm">
                This reset link is invalid or has expired. Reset links last 1 hour and work once —
                request a fresh one.
              </p>
              <Link href="/forgot-password" className="text-primary text-sm hover:underline">
                Request a new reset link
              </Link>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="mt-6 space-y-3.5">
              <div className="grid gap-1.5">
                <Label htmlFor="password">New password</Label>
                <div className="relative">
                  <Lock className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                  <Input
                    id="password"
                    type="password"
                    required
                    autoComplete="new-password"
                    className="pl-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="confirm">Confirm new password</Label>
                <div className="relative">
                  <Lock className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                  <Input
                    id="confirm"
                    type="password"
                    required
                    autoComplete="new-password"
                    className="pl-9"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" className="mt-2 w-full gap-1.5" disabled={loading}>
                {loading ? 'Updating…' : 'Update password'}
                {!loading ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
            </form>
          )}
        </div>
      </div>
    </motion.div>
  )
}
