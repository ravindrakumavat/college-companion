import { redirect } from 'next/navigation'

import { requireAuth } from '@/lib/auth-server'
import { prisma } from '@/lib/prisma'
import ActivateForm from './activate-form'

// Activation (Phase 1). The invitee lands here after clicking the emailed
// activation link, which verified their email and created a session.
// Only users with mustSetPassword may set a first password here — everyone
// else is sent to the dashboard.
export default async function ActivatePage() {
  const ctx = await requireAuth('/activate')
  const user = await prisma.user.findUnique({
    where: { id: ctx.user.id },
    select: { mustSetPassword: true, name: true },
  })
  if (!user?.mustSetPassword) {
    redirect('/dashboard')
  }
  return <ActivateForm name={ctx.user.name} />
}
