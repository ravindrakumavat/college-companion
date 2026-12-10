'use client'

import * as React from 'react'
import { toast } from 'sonner'

import { inviteUser } from '@/lib/actions/auth'
import { Button } from '@/components/ui/button'
import { GlassCard } from '@/components/shared/glass-card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const ROLES = [
  { value: 'STUDENT', label: 'Student' },
  { value: 'FACULTY', label: 'Faculty' },
  { value: 'HOD', label: 'Head of Department' },
  { value: 'COLLEGE_ADMIN', label: 'College Admin' },
] as const

export default function InviteForm() {
  const [role, setRole] = React.useState<string>('STUDENT')
  const [loading, setLoading] = React.useState(false)

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    try {
      const formData = new FormData(e.currentTarget)
      formData.set('role', role)
      const result = await inviteUser(formData)
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success(result.message)
      e.currentTarget.reset()
    } catch {
      toast.error('Something went wrong — try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <GlassCard className="max-w-xl p-6">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-1.5">
          <Label htmlFor="invite-name">Full name</Label>
          <Input id="invite-name" name="name" required minLength={2} placeholder="Aarav Mehta" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="invite-email">College email</Label>
          <Input
            id="invite-email"
            name="email"
            type="email"
            required
            placeholder="name@college.edu.in"
          />
          <p className="text-muted-foreground text-xs">
            Must be a college email address. The invitation link is sent here.
          </p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="invite-role">Role</Label>
          <Select value={role} onValueChange={(v) => setRole(v ?? 'STUDENT')} items={ROLES}>
            <SelectTrigger id="invite-role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" disabled={loading}>
          {loading ? 'Sending invitation…' : 'Send invitation'}
        </Button>
      </form>
    </GlassCard>
  )
}
