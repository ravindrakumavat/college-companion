import * as React from 'react'
import Link from 'next/link'
import { GraduationCap } from 'lucide-react'

import { ModeToggle } from '@/components/mode-toggle'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden">
      <header className="border-foreground relative mx-auto flex w-full max-w-6xl items-center justify-between border-b-2 px-4 py-5 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="bg-primary text-primary-foreground flex h-8 w-8 items-center justify-center rounded-xl">
            <GraduationCap className="h-4 w-4" strokeWidth={2.4} />
          </span>
          <span className="text-sm font-semibold tracking-tight">College Companion</span>
        </Link>
        <ModeToggle />
      </header>

      <main className="relative flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        {children}
      </main>

      <footer className="text-muted-foreground relative mx-auto w-full max-w-6xl px-4 py-5 text-center text-xs sm:px-6">
        © 2026 College Companion · By signing in you agree to our{' '}
        <Link href="#" className="hover:text-foreground underline-offset-2 hover:underline">
          terms
        </Link>{' '}
        and{' '}
        <Link href="#" className="hover:text-foreground underline-offset-2 hover:underline">
          privacy policy
        </Link>
        .
      </footer>
    </div>
  )
}
