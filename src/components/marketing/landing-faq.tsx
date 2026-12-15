'use client'

import * as React from 'react'
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { cn } from '@/lib/utils'

export type FaqItem = { q: string; a: string }

export function LandingFaq({ items }: { items: FaqItem[] }) {
  const [open, setOpen] = useState<number | null>(0)

  return (
    <ul className="border-border bg-card divide-border divide-y rounded-2xl border shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      {items.map((item, i) => {
        const isOpen = open === i
        return (
          <li key={item.q}>
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : i)}
              aria-expanded={isOpen}
              className={cn(
                'group flex w-full items-center justify-between gap-4 px-5 py-5 text-left transition-colors',
                'hover:bg-muted/50',
              )}
            >
              <span className="text-sm font-medium sm:text-base">{item.q}</span>
              <ChevronDown
                className={cn(
                  'text-muted-foreground h-4 w-4 shrink-0 transition-transform duration-200',
                  isOpen && 'rotate-180',
                )}
              />
            </button>
            {isOpen ? (
              <p className="animate-fade-in text-muted-foreground px-5 pb-5 text-sm leading-relaxed sm:text-[15px]">
                {item.a}
              </p>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
