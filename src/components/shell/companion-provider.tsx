'use client'

import * as React from 'react'
import { createContext, useContext, useState } from 'react'

import { AskCompanion } from '@/components/shared/ask-companion'

type CompanionCtx = {
  open: boolean
  setOpen: (v: boolean) => void
}

const Ctx = createContext<CompanionCtx | null>(null)

export function CompanionProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)

  return (
    <Ctx.Provider value={{ open, setOpen }}>
      {children}
      <AskCompanion open={open} onOpenChange={setOpen} />
    </Ctx.Provider>
  )
}

export function useCompanion() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useCompanion must be used inside <CompanionProvider>')
  return ctx
}
