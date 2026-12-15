'use client'

import * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowUp, Flag, Loader2, Sparkles, ThumbsUp } from 'lucide-react'
import { toast } from 'sonner'

import { cn } from '@/lib/utils'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { askCompanionAction, companionFeedbackAction } from '@/lib/actions/companion'
import { runAction } from '@/lib/run-action'

// AI companion chat (Phase 3, C1). Replaces the Phase 0 keyword-mock
// sheet: every answer now comes from the server action, which
// enforces the kill switch + daily caps and answers only from the
// signed-in user's own records. Answers are labelled AI-generated
// and carry feedback/report controls. The same chat renders in the
// topbar sheet and on the /companion page.

export type CompanionChatStatus = {
  available: boolean
  message: string | null
  remainingToday: number
  dailyLimit: number
}

type Msg = {
  id: string
  role: 'user' | 'assistant'
  content: string
  requestId?: string
  feedback?: 'HELPFUL' | 'REPORTED'
}

const suggestions = [
  'How is my attendance this term?',
  'What is due this week?',
  'When is my next exam and where?',
  'Summarise my released grades.',
]

function formatLine(line: string) {
  // Render **bold** segments inline
  const parts = line.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="text-foreground font-semibold">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('_') && part.endsWith('_')) {
      return (
        <em key={i} className="opacity-80">
          {part.slice(1, -1)}
        </em>
      )
    }
    return <React.Fragment key={i}>{part}</React.Fragment>
  })
}

export function CompanionChat({
  status: initialStatus,
  firstName,
  initials,
  className,
}: {
  status: CompanionChatStatus
  firstName: string
  initials: string
  className?: string
}) {
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Hi ${firstName}! I'm your Companion. Ask me about your attendance, deadlines, timetable or grades — I answer only from your own records.`,
    },
  ])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [remaining, setRemaining] = useState(initialStatus.remainingToday)
  const [unavailable, setUnavailable] = useState<string | null>(
    initialStatus.available ? null : initialStatus.message,
  )
  const scrollRef = useRef<HTMLDivElement>(null)
  const idCounter = useRef(1)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, pending])

  const send = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || pending || unavailable) return
    idCounter.current += 1
    const userMsg: Msg = { id: `u-${idCounter.current}`, role: 'user', content: trimmed }
    setMessages((m) => [...m, userMsg])
    setDraft('')
    setPending(true)
    const fd = new FormData()
    fd.set('question', trimmed)
    void (async () => {
      try {
        const result = await askCompanionAction(fd)
        if (typeof result.remainingToday === 'number') setRemaining(result.remainingToday)
        idCounter.current += 1
        if (result.ok && result.answer) {
          setMessages((m) => [
            ...m,
            {
              id: `a-${idCounter.current}`,
              role: 'assistant',
              content: result.answer as string,
              requestId: result.requestId,
            },
          ])
        } else {
          setMessages((m) => [
            ...m,
            { id: `a-${idCounter.current}`, role: 'assistant', content: result.message },
          ])
          // Cap / kill-switch / no-key states will not fix themselves
          // by asking again — disable the input with the reason.
          if (result.remainingToday === 0 || !initialStatus.available) {
            setUnavailable(result.message)
          }
        }
      } catch {
        idCounter.current += 1
        setMessages((m) => [
          ...m,
          {
            id: `a-${idCounter.current}`,
            role: 'assistant',
            content: 'The AI companion is unavailable right now. Please try again in a bit.',
          },
        ])
      } finally {
        setPending(false)
      }
    })()
  }

  const giveFeedback = (msg: Msg, feedback: 'HELPFUL' | 'REPORTED') => {
    if (!msg.requestId || msg.feedback) return
    const fd = new FormData()
    fd.set('requestId', msg.requestId)
    fd.set('feedback', feedback)
    void runAction(
      () => companionFeedbackAction(fd),
      (res) => {
        toast.success(res.message)
        setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, feedback } : x)))
      },
    )
  }

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col', className)}>
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        {messages.map((m) => (
          <motion.div
            key={m.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30, mass: 0.9 }}
            className={cn('flex gap-3', m.role === 'user' && 'flex-row-reverse')}
          >
            <span
              className={cn(
                'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold',
                m.role === 'user'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-foreground text-background',
              )}
            >
              {m.role === 'user' ? initials : <Sparkles className="h-3.5 w-3.5" />}
            </span>
            <div className="max-w-[80%]">
              <div
                className={cn(
                  'rounded-2xl px-4 py-3 text-[15px] leading-relaxed whitespace-pre-line',
                  m.role === 'user'
                    ? 'bg-primary text-primary-foreground rounded-tr-md'
                    : 'bg-card text-foreground border-border shadow-card rounded-tl-md border',
                )}
              >
                {m.content.split('\n').map((line, i) => (
                  <p key={i} className={i > 0 ? 'mt-1' : ''}>
                    {formatLine(line)}
                  </p>
                ))}
              </div>
              {m.role === 'assistant' && m.requestId ? (
                <div className="mt-1.5 flex items-center gap-2 px-1">
                  <span className="text-muted-foreground text-[11px]">AI-generated</span>
                  <button
                    type="button"
                    aria-label="Helpful"
                    disabled={Boolean(m.feedback)}
                    onClick={() => giveFeedback(m, 'HELPFUL')}
                    className={cn(
                      'text-muted-foreground hover:text-foreground disabled:opacity-60',
                      m.feedback === 'HELPFUL' && 'text-primary',
                    )}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Report this answer"
                    disabled={Boolean(m.feedback)}
                    onClick={() => giveFeedback(m, 'REPORTED')}
                    className={cn(
                      'text-muted-foreground hover:text-foreground disabled:opacity-60',
                      m.feedback === 'REPORTED' && 'text-neutral-500',
                    )}
                  >
                    <Flag className="h-3.5 w-3.5" />
                  </button>
                  {m.feedback ? (
                    <span className="text-muted-foreground text-[11px]">
                      {m.feedback === 'REPORTED' ? 'Reported' : 'Thanks'}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </motion.div>
        ))}

        {pending ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30, mass: 0.9 }}
            className="flex gap-3"
          >
            <span className="bg-foreground text-background mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <div className="bg-card border-border inline-flex items-center gap-2 rounded-2xl rounded-tl-md border px-3.5 py-3 text-sm">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="text-muted-foreground">Looking through your records…</span>
            </div>
          </motion.div>
        ) : null}

        {messages.length === 1 && !pending && !unavailable ? (
          <div className="pt-2">
            <p className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase">
              Try asking
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="border-border bg-card shadow-card h-full rounded-xl border px-3 py-2.5 text-left text-sm transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-px hover:border-neutral-300 dark:hover:border-neutral-600"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(draft)
        }}
        className="shrink-0 border-t p-4"
      >
        {unavailable ? (
          <p className="bg-muted rounded-xl px-3.5 py-3 text-sm leading-relaxed">{unavailable}</p>
        ) : (
          <div className="bg-card flex items-end gap-2 rounded-2xl border p-2 transition-[border-color,box-shadow] duration-150 focus-within:border-neutral-400 focus-within:ring-2 focus-within:ring-neutral-900/15 dark:focus-within:ring-white/25">
            <textarea
              rows={1}
              value={draft}
              maxLength={500}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send(draft)
                }
              }}
              placeholder="Ask about attendance, exams, anything…"
              aria-label="Ask the AI companion a question"
              className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2.5 py-1.5 text-sm outline-none"
            />
            <Button
              type="submit"
              size="icon-sm"
              className={cn(
                'shrink-0 rounded-xl transition-[transform,opacity,background-color,color] duration-150',
                draft.trim() && !pending
                  ? 'bg-primary text-primary-foreground scale-100 opacity-100'
                  : 'bg-muted text-muted-foreground scale-95 opacity-60',
              )}
              disabled={!draft.trim() || pending}
              aria-label="Send"
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
          </div>
        )}
        <p className="text-muted-foreground mt-2 text-center text-[11px]">
          Answers are AI-generated from your own records only. {remaining} of{' '}
          {initialStatus.dailyLimit} questions left today.
        </p>
      </form>
    </div>
  )
}

type AskCompanionProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  status: CompanionChatStatus
  firstName: string
  initials: string
}

export function AskCompanion({
  open,
  onOpenChange,
  status,
  firstName,
  initials,
}: AskCompanionProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md md:max-w-lg">
        <SheetHeader className="border-b p-5">
          <div className="flex items-center gap-3">
            <span className="bg-foreground text-background relative flex h-10 w-10 items-center justify-center rounded-xl">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <SheetTitle className="text-base font-semibold tracking-tight">
                Ask Companion
              </SheetTitle>
              <SheetDescription className="text-muted-foreground text-xs">
                AI answers from your own records only.
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <CompanionChat status={status} firstName={firstName} initials={initials} />
      </SheetContent>
    </Sheet>
  )
}
