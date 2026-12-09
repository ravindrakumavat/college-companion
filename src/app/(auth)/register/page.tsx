'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, Building2, GraduationCap, Mail, User } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export default function RegisterPage() {
  const router = useRouter()
  const [loading, setLoading] = React.useState(false)

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    setTimeout(() => {
      toast.success('Account created — welcome to Companion!')
      router.push('/dashboard')
    }, 800)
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
              Create your account
            </p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Join your college, beautifully
            </h1>
            <p className="text-muted-foreground text-sm">
              Takes 30 seconds. We will pre-fill your courses afterwards.
            </p>
          </div>

          <form onSubmit={onSubmit} className="mt-6 space-y-3.5">
            <div className="grid gap-1.5">
              <Label htmlFor="name">Full name</Label>
              <div className="relative">
                <User className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                <Input id="name" required placeholder="Aarav Mehta" className="pl-9" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="email">College email</Label>
              <div className="relative">
                <Mail className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="email"
                  type="email"
                  required
                  placeholder="you@college.edu.in"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="college">College</Label>
                <div className="relative">
                  <Building2 className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                  <Input id="college" required placeholder="VESIT Mumbai" className="pl-9" />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="dept">Department</Label>
                <Select>
                  <SelectTrigger id="dept" className="w-full">
                    <span className="text-muted-foreground inline-flex items-center gap-2">
                      <GraduationCap className="h-4 w-4" />
                      <SelectValue placeholder="Select department" />
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cs">Computer Engineering</SelectItem>
                    <SelectItem value="it">Information Technology</SelectItem>
                    <SelectItem value="ec">Electronics</SelectItem>
                    <SelectItem value="me">Mechanical</SelectItem>
                    <SelectItem value="ce">Civil</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  required
                  minLength={8}
                  placeholder="••••••••"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="confirm">Confirm</Label>
                <Input id="confirm" type="password" required minLength={8} placeholder="••••••••" />
              </div>
            </div>

            <Button type="submit" className="mt-2 w-full gap-1.5" disabled={loading}>
              {loading ? 'Creating account…' : 'Create account'}
              {!loading ? <ArrowRight className="h-4 w-4" /> : null}
            </Button>
          </form>

          <p className="text-muted-foreground mt-5 text-center text-sm">
            Already a student?{' '}
            <Link href="/login" className="text-primary font-medium hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </motion.div>
  )
}
