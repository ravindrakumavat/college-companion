'use client'

import * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowUp, Loader2, Sparkles } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'

type Msg = { role: 'user' | 'assistant'; content: string; id: string }

const seedMessages: Msg[] = [
  {
    id: 'm1',
    role: 'assistant',
    content:
      "Hi Aarav! I’m your Companion. Ask me anything about your attendance, deadlines or timetable — I’ll dig through the data for you.",
  },
]

const suggestions = [
  'How many lectures can I miss in Cloud Computing?',
  'What is due this week?',
  'Summarise my performance this fortnight.',
  'When is my next exam and where?',
]

/**
 * Generates a believable, deterministic reply for a given prompt.
 * Replies reference real numbers from the mock data so they feel grounded.
 */
function generateReply(prompt: string): string {
  const p = prompt.toLowerCase()

  if (p.includes('cloud') && (p.includes('miss') || p.includes('attendance'))) {
    return [
      "You’re at **55% in Cloud Computing** (20 / 36 classes).",
      'To reach 75% by the end of the semester you must attend the **next 16 consecutive lectures**.',
      'I’d recommend not skipping any more — exam eligibility kicks in below 75%.',
    ].join('\n\n')
  }

  if (p.includes('due') || p.includes('deadline') || p.includes('this week')) {
    return [
      'Here is what’s due in the next 7 days:',
      '• **Lex & Yacc parser** — 19 May (System Programming)',
      '• **AES-128 encryption demo** — 22 May (Cryptography)',
      '• **Android sensor app** — 25 May (Mobile Computing)',
      'Start with Lex & Yacc — it has the highest weightage in your internals.',
    ].join('\n')
  }

  if (p.includes('exam') || p.includes('test')) {
    return [
      'Your next exam is **System Programming on 21 May at 10:00 AM**.',
      'Hall A · Room 312 · 3 hours.',
      "I'll send you a reminder the night before. Want me to also prepare a 1-page revision sheet?",
    ].join('\n')
  }

  if (p.includes('performance') || p.includes('grade') || p.includes('gpa')) {
    return [
      'Looking at the last 8 fortnights:',
      '• Attendance trend — **84% → 89%** (↑5%)',
      '• Assessment score — **72 → 88** (↑16 pts)',
      '• Current GPA — **8.74**, rank **#12 of 240**.',
      'You’re on track for a 9.0+ this sem if you don’t miss the cloud labs.',
    ].join('\n')
  }

  if (p.includes('hello') || p.includes('hi') || p.includes('hey')) {
    return 'Hey! What can I help you with today — attendance, deadlines, or something else?'
  }

  if (p.includes('complaint') || p.includes('ticket')) {
    return [
      'You have **2 open complaints**:',
      '• CMP-2031 — Wi-Fi disconnects in Block C (in progress, last update 9 AM today)',
      '• CMP-2030 — Mess menu repeating (open, awaiting acknowledgement)',
      'Want me to nudge the admin team for an update on CMP-2030?',
    ].join('\n')
  }

  return [
    `I took a look at your data for: _“${prompt}”_.`,
    'Here is a quick summary based on what I can see:',
    '• Overall attendance — **83%** (above the 75% threshold)',
    '• Pending assignments — **3**, 1 overdue',
    '• Next exam — System Programming in **4 days**',
    'Ask me a more specific question and I will pull the exact numbers.',
  ].join('\n')
}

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

type AskCompanionProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AskCompanion({ open, onOpenChange }: AskCompanionProps) {
  const [messages, setMessages] = useState<Msg[]>(seedMessages)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const idCounter = useRef(1)

  // Autoscroll on new message
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, pending])

  const send = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || pending) return
    idCounter.current += 1
    const userMsg: Msg = { id: `u-${idCounter.current}`, role: 'user', content: trimmed }
    setMessages((m) => [...m, userMsg])
    setDraft('')
    setPending(true)
    setTimeout(() => {
      idCounter.current += 1
      const reply: Msg = {
        id: `a-${idCounter.current}`,
        role: 'assistant',
        content: generateReply(trimmed),
      }
      setMessages((m) => [...m, reply])
      setPending(false)
    }, 850)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md md:max-w-lg"
      >
        <SheetHeader className="border-b p-5">
          <div className="flex items-center gap-3">
            <span className="from-primary relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br to-cyan-500 text-white shadow-md shadow-blue-500/30">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <SheetTitle className="text-base font-semibold tracking-tight">
                Ask Companion
              </SheetTitle>
              <SheetDescription className="text-muted-foreground text-xs">
                Your AI study buddy. Trained on your dashboard.
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.map((m) => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className={cn('flex gap-3', m.role === 'user' && 'flex-row-reverse')}
            >
              <span
                className={cn(
                  'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold',
                  m.role === 'user'
                    ? 'bg-primary text-primary-foreground'
                    : 'from-primary bg-gradient-to-br to-cyan-500 text-white',
                )}
              >
                {m.role === 'user' ? 'AM' : <Sparkles className="h-3.5 w-3.5" />}
              </span>
              <div
                className={cn(
                  'max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line',
                  m.role === 'user'
                    ? 'bg-primary text-primary-foreground rounded-tr-md'
                    : 'bg-muted/70 text-foreground rounded-tl-md',
                )}
              >
                {m.content.split('\n').map((line, i) => (
                  <p key={i} className={i > 0 ? 'mt-1' : ''}>
                    {formatLine(line)}
                  </p>
                ))}
              </div>
            </motion.div>
          ))}

          {pending ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex gap-3"
            >
              <span className="from-primary mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br to-cyan-500 text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <div className="bg-muted/70 inline-flex items-center gap-2 rounded-2xl rounded-tl-md px-3.5 py-3 text-sm">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span className="text-muted-foreground">Looking through your data…</span>
              </div>
            </motion.div>
          ) : null}

          {messages.length === 1 && !pending ? (
            <div className="pt-2">
              <p className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase">
                Try asking
              </p>
              <div className="flex flex-col gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="border-border/60 hover:border-primary/40 hover:bg-primary/[0.03] rounded-xl border px-3 py-2 text-left text-sm transition-colors"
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
          className="border-t p-4"
        >
          <div className="bg-muted/40 focus-within:ring-primary/30 flex items-end gap-2 rounded-2xl border p-1.5 transition-shadow focus-within:ring-2">
            <textarea
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send(draft)
                }
              }}
              placeholder="Ask about attendance, exams, anything…"
              className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2.5 py-1.5 text-sm outline-none"
            />
            <Button
              type="submit"
              size="icon-sm"
              className="shrink-0 rounded-xl"
              disabled={!draft.trim() || pending}
              aria-label="Send"
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-muted-foreground mt-2 text-center text-[11px]">
            Companion uses your dashboard data only — never shared with third parties.
          </p>
        </form>
      </SheetContent>
    </Sheet>
  )
}
