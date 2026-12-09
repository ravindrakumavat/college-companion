'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, Lock, Mail } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default function LoginPage() {
  const router = useRouter()
  const [loading, setLoading] = React.useState(false)

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    setTimeout(() => {
      toast.success('Welcome back, Aarav!')
      router.push('/dashboard')
    }, 700)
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
              Welcome back
            </p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Sign in to your campus
            </h1>
            <p className="text-muted-foreground text-sm">
              Use your college email or your Companion account.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-2">
            <Button variant="outline" type="button" className="w-full">
              <svg viewBox="0 0 24 24" className="mr-1.5 h-4 w-4" aria-hidden>
                <path
                  fill="currentColor"
                  d="M21.35 11.1H12v2.94h5.36c-.23 1.5-1.62 4.39-5.36 4.39-3.23 0-5.86-2.67-5.86-5.96s2.63-5.96 5.86-5.96c1.84 0 3.07.78 3.78 1.45l2.58-2.49C16.85 4.05 14.66 3 12 3 6.97 3 2.9 7.07 2.9 12.1S6.97 21.2 12 21.2c6.92 0 8.62-6.07 7.94-9.1Z"
                />
              </svg>
              Google
            </Button>
            <Button variant="outline" type="button" className="w-full">
              <svg viewBox="0 0 24 24" className="mr-1.5 h-4 w-4" aria-hidden>
                <path
                  fill="currentColor"
                  d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03A9.5 9.5 0 0 1 12 6.8c.85.004 1.7.115 2.5.34 1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.86v2.76c0 .27.18.58.69.48A10 10 0 0 0 12 2z"
                />
              </svg>
              GitHub
            </Button>
          </div>

          <div className="text-muted-foreground my-5 flex items-center gap-3 text-[11px] tracking-wider uppercase">
            <span className="bg-border/80 h-px flex-1" />
            or with email
            <span className="bg-border/80 h-px flex-1" />
          </div>

          <form onSubmit={onSubmit} className="space-y-3.5">
            <div className="grid gap-1.5">
              <Label htmlFor="email">Email</Label>
              <div className="relative">
                <Mail className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  defaultValue="aarav.mehta@vesit.edu.in"
                  className="pl-9"
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link href="#" className="text-primary text-xs hover:underline">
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
                  defaultValue="demo-password"
                />
              </div>
            </div>

            <Button type="submit" className="mt-2 w-full gap-1.5" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
              {!loading ? <ArrowRight className="h-4 w-4" /> : null}
            </Button>
          </form>

          <p className="text-muted-foreground mt-5 text-center text-sm">
            New to Companion?{' '}
            <Link href="/register" className="text-primary font-medium hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </motion.div>
  )
}
