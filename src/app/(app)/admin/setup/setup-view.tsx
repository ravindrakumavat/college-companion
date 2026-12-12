'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react'
import { toast } from 'sonner'

import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button, buttonVariants } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { acceptTerms } from '@/lib/actions/onboarding'
import { setupProgress, type SetupStep } from '@/lib/onboarding'
import { cn } from '@/lib/utils'

export function SetupView({ collegeName, steps }: { collegeName: string; steps: SetupStep[] }) {
  const router = useRouter()
  const [accepting, setAccepting] = React.useState(false)
  const progress = setupProgress(steps)

  async function onAcceptTerms() {
    setAccepting(true)
    try {
      const result = await acceptTerms()
      if (result.ok) {
        toast.success(result.message)
        router.refresh()
      } else {
        toast.error(result.message)
      }
    } catch {
      toast.error('Something went wrong — try again.')
    } finally {
      setAccepting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Set up your college"
        description={`A guided checklist for ${collegeName}. Steps tick themselves off as the real data lands — nothing to mark by hand.`}
      />

      <GlassCard className="space-y-3 p-6">
        <div className="flex items-center justify-between text-sm">
          <p className="font-medium">
            {progress.complete
              ? 'Setup complete — your college is live.'
              : `${progress.done} of ${progress.total} steps done`}
          </p>
          <p className="text-muted-foreground">
            {Math.round((progress.done / progress.total) * 100)}%
          </p>
        </div>
        <Progress value={(progress.done / progress.total) * 100} />
        {progress.complete ? (
          <p className="text-muted-foreground text-sm">
            Branding, terms, departments, faculty, students, timetable and first attendance are all
            in place. The{' '}
            <Link href="/help" className="underline">
              help centre
            </Link>{' '}
            covers day-to-day tasks from here.
          </p>
        ) : null}
      </GlassCard>

      <GlassCard className="overflow-hidden">
        <ol className="divide-y">
          {steps.map((step) => (
            <li key={step.key} className="flex items-start gap-3 px-5 py-4">
              {step.done ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
              ) : (
                <Circle className="text-muted-foreground mt-0.5 h-5 w-5 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className={cn('font-medium', step.done && 'text-muted-foreground line-through')}>
                  {step.title}
                </p>
                <p className="text-muted-foreground mt-0.5 text-sm">{step.description}</p>
                {step.key === 'terms' && !step.done ? (
                  <p className="mt-2 text-sm">
                    Read the{' '}
                    <Link href="/terms" target="_blank" className="underline">
                      terms of use
                    </Link>{' '}
                    and{' '}
                    <Link href="/privacy" target="_blank" className="underline">
                      privacy policy
                    </Link>
                    , then accept for your college.
                  </p>
                ) : null}
              </div>
              {step.done ? (
                <span className="text-muted-foreground shrink-0 text-sm">Done</span>
              ) : step.key === 'terms' ? (
                <Button size="sm" onClick={onAcceptTerms} disabled={accepting} className="shrink-0">
                  {accepting ? 'Accepting…' : 'Accept terms'}
                </Button>
              ) : (
                <Link
                  href={step.href}
                  className={buttonVariants({ size: 'sm', variant: 'outline' }) + ' shrink-0 gap-1'}
                >
                  Open <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </li>
          ))}
        </ol>
      </GlassCard>
    </div>
  )
}
