'use client'

import * as React from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Mail } from 'lucide-react'
import { toast } from 'sonner'

import { authClient } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

// Forgot password (Phase 1). The response is deliberately generic —
// whether or not the email exists, the same message is shown, so the
// page never leaks which emails have accounts.
export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [sent, setSent] = React.useState(false)

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    await authClient.requestPasswordReset({
      email,
      redirectTo: '/reset-password',
    })
    setLoading(false)
    setSent(true)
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
              Forgot your password?
            </h1>
            <p className="text-muted-foreground text-sm">
              Enter your college email and we will send you a reset link.
            </p>
          </div>

          {sent ? (
            <div className="mt-6 space-y-4">
              <p className="text-sm">
                If an account exists for <span className="font-semibold">{email}</span>, a password
                reset link is on its way. The link expires in 1 hour.
              </p>
              <Link
                href="/login"
                className="text-primary inline-flex items-center gap-1.5 text-sm hover:underline"
              >
                <ArrowLeft className="h-4 w-4" /> Back to sign in
              </Link>
            </div>
          ) : (
            <form
              onSubmit={onSubmit}
              className="mt-6 space-y-3.5"
              onError={() => toast.error('Could not send the reset email. Try again later.')}
            >
              <div className="grid gap-1.5">
                <Label htmlFor="email">College email</Label>
                <div className="relative">
                  <Mail className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                  <Input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@college.edu.in"
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" className="mt-2 w-full gap-1.5" disabled={loading}>
                {loading ? 'Sending…' : 'Send reset link'}
                {!loading ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
              <Link
                href="/login"
                className="text-muted-foreground mx-auto block w-fit text-center text-xs hover:underline"
              >
                Back to sign in
              </Link>
            </form>
          )}
        </div>
      </div>
    </motion.div>
  )
}
