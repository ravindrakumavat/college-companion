'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { ArrowRight, MailCheck } from 'lucide-react'

import { buttonVariants } from '@/components/ui/button'

// Invite / activation only (Phase 1). There is NO open registration:
// accounts are created by a college admin, who sends an activation email.
// The old public sign-up form was removed deliberately — this page
// explains the flow instead of pretending anyone can self-register.
export default function RegisterPage() {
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
              Join your college
            </p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Accounts are invite-only
            </h1>
            <p className="text-muted-foreground text-sm">
              Your college admin creates your account and sends you an activation email. There is no
              public sign-up — that keeps student data inside your college.
            </p>
          </div>

          <div className="mt-6 space-y-4">
            <div className="flex gap-3">
              <span className="bg-primary/10 text-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold">
                1
              </span>
              <p className="text-sm">
                <span className="font-semibold">Your admin invites you.</span>{' '}
                <span className="text-muted-foreground">
                  They add your college email to Companion.
                </span>
              </p>
            </div>
            <div className="flex gap-3">
              <span className="bg-primary/10 text-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold">
                2
              </span>
              <p className="text-sm">
                <span className="font-semibold">Check your inbox.</span>{' '}
                <span className="text-muted-foreground">
                  The activation email verifies your address and takes you to set your password.
                </span>
              </p>
            </div>
            <div className="flex gap-3">
              <span className="bg-primary/10 text-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                <MailCheck className="h-4 w-4" />
              </span>
              <p className="text-sm">
                <span className="font-semibold">Sign in.</span>{' '}
                <span className="text-muted-foreground">
                  Use your college email and the password you just set.
                </span>
              </p>
            </div>
          </div>

          <Link href="/login" className={buttonVariants({ className: 'mt-7 w-full gap-1.5' })}>
            Go to sign in
            <ArrowRight className="h-4 w-4" />
          </Link>

          <p className="text-muted-foreground mt-5 text-center text-sm">
            No invitation yet? Ask your college admin or IT team to invite your college email.
          </p>
        </div>
      </div>
    </motion.div>
  )
}
