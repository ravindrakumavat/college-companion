'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, Lock } from 'lucide-react'
import { toast } from 'sonner'

import { setInitialPassword } from '@/lib/actions/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default function ActivateForm({ name }: { name: string }) {
  const router = useRouter()
  const [loading, setLoading] = React.useState(false)

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    try {
      const result = await setInitialPassword(new FormData(e.currentTarget))
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success(result.message)
      router.push('/dashboard')
      router.refresh()
    } catch {
      toast.error('Something went wrong — try again.')
    } finally {
      setLoading(false)
    }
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
              Activate your account
            </p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Welcome, {name}</h1>
            <p className="text-muted-foreground text-sm">
              Your email is verified. Set a password to finish activating your account — at least 8
              characters.
            </p>
          </div>

          <form onSubmit={onSubmit} className="mt-6 space-y-3.5">
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Lock className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="pl-9"
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="confirm">Confirm password</Label>
              <div className="relative">
                <Lock className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="confirm"
                  name="confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="pl-9"
                />
              </div>
            </div>
            <Button type="submit" className="mt-2 w-full gap-1.5" disabled={loading}>
              {loading ? 'Setting password…' : 'Set password and continue'}
              {!loading ? <ArrowRight className="h-4 w-4" /> : null}
            </Button>
          </form>
        </div>
      </div>
    </motion.div>
  )
}
