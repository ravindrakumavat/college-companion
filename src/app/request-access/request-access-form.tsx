'use client'

import * as React from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { submitSignupRequest } from '@/lib/actions/onboarding'

// Request-access form (Phase 5, E2). Includes a honeypot field
// ("website") hidden from humans — bots that fill every field get a
// fake success and store nothing (see submitSignupRequest).
export function RequestAccessForm() {
  const [pending, setPending] = React.useState(false)
  const [sent, setSent] = React.useState(false)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setPending(true)
    try {
      const result = await submitSignupRequest(new FormData(form))
      if (result.ok) {
        setSent(true)
        toast.success(result.message)
        form.reset()
      } else {
        toast.error(result.message)
      }
    } catch {
      toast.error('Something went wrong — try again.')
    } finally {
      setPending(false)
    }
  }

  if (sent) {
    return (
      <div className="bg-card mt-8 rounded-2xl border p-6">
        <h2 className="text-lg font-semibold">Request received</h2>
        <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
          Thanks — we review every college manually and will email the contact address about the
          free pilot. There is nothing else you need to do right now.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="bg-card mt-8 space-y-4 rounded-2xl border p-6">
      {/* Honeypot: hidden from people, tempting to bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="space-y-2">
        <Label htmlFor="collegeName">College name</Label>
        <Input
          id="collegeName"
          name="collegeName"
          required
          maxLength={120}
          autoComplete="organization"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="city">City</Label>
          <Input id="city" name="city" required maxLength={80} autoComplete="address-level2" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="state">State</Label>
          <Input id="state" name="state" required maxLength={80} autoComplete="address-level1" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contactName">Your name</Label>
          <Input id="contactName" name="contactName" required maxLength={100} autoComplete="name" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contactEmail">Work email</Label>
          <Input
            id="contactEmail"
            name="contactEmail"
            type="email"
            required
            maxLength={120}
            autoComplete="email"
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contactPhone">Phone (optional)</Label>
          <Input id="contactPhone" name="contactPhone" maxLength={20} autoComplete="tel" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="approxStudents">Approx. students (optional)</Label>
          <Input id="approxStudents" name="approxStudents" type="number" min={1} max={200000} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="message">Anything we should know? (optional)</Label>
        <Textarea id="message" name="message" maxLength={1000} rows={4} />
      </div>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? 'Sending…' : 'Request free pilot'}
      </Button>
      <p className="text-muted-foreground text-xs leading-relaxed">
        We use these details only to review your request and contact you about the pilot. See the
        privacy policy for how data is handled.
      </p>
    </form>
  )
}
