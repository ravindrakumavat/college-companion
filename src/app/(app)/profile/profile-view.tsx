'use client'

import * as React from 'react'
import { useRef, useState, useTransition } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Award,
  BookOpenCheck,
  Camera,
  Clock,
  GraduationCap,
  Mail,
  MapPin,
  PenLine,
  Phone,
  ShieldCheck,
  Star,
} from 'lucide-react'

import { cn, initialsOf } from '@/lib/utils'
import type { ProfileData } from '@/lib/student-data'
import { updateProfile } from '@/lib/actions/student'
import { runAction } from '@/lib/run-action'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Progress } from '@/components/ui/progress'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function ProfileView({ data, threshold }: { data: ProfileData; threshold: number }) {
  const { user, enrolment } = data
  const initials = initialsOf(user.name)

  const [phone, setPhone] = useState(user.phone ?? '')
  const [savedPhone, setSavedPhone] = useState(user.phone ?? '')
  const [isPending, startTransition] = useTransition()
  const phoneRef = useRef<HTMLInputElement>(null)
  const dirty = phone !== savedPhone
  const phoneEditable = data.editableFields.includes('phone')
  const photoEditable = data.editableFields.includes('photo')
  // The copy reflects what is actually editable. Photo upload is not
  // wired yet (T3), so it is never claimed as editable here — the
  // Change photo button says so itself.
  const editableCopy = phoneEditable
    ? 'Name, email, roll number, department and semester are managed by your college — only your phone number is editable here.'
    : 'Name, email, roll number, department and semester are managed by your college — nothing here is editable yet.'

  const stats = [
    {
      icon: Award,
      label: 'Current GPA',
      value: data.gpa !== null ? data.gpa.toFixed(2) : '—',
      tint: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
    },
    {
      icon: BookOpenCheck,
      label: 'Subjects',
      value: data.subjects.length,
      tint: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400',
    },
    {
      icon: Star,
      label: 'Class rank',
      value: data.rank !== null ? `#${data.rank}` : '—',
      tint: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    },
    {
      icon: Clock,
      label: 'Attendance',
      value: `${data.overallAttendance.pct}%`,
      tint: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    },
  ]

  const handleSave = (e?: React.FormEvent) => {
    e?.preventDefault()
    const fd = new FormData()
    fd.set('phone', phone)
    startTransition(async () => {
      await runAction(
        () => updateProfile(fd),
        (res) => {
          setSavedPhone(phone)
          toast.success(res.message)
        },
      )
    })
  }

  const handleDiscard = () => {
    setPhone(savedPhone)
    if (dirty) toast.info('Changes discarded.')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Profile"
        title="Your academic identity"
        description="The single source of truth for your courses, contact details and progress."
        actions={
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() => {
              phoneRef.current?.focus()
              toast.info('Scroll down — your editable fields are right below.')
            }}
          >
            <PenLine className="h-3.5 w-3.5" /> Edit profile
          </Button>
        }
      />

      {/* Profile banner */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <GlassCard className="relative overflow-hidden">
          <div className="from-primary/30 absolute inset-x-0 top-0 h-32 bg-gradient-to-br via-cyan-500/20 to-transparent" />
          <div className="absolute -top-16 -right-16 h-48 w-48 rounded-full bg-blue-500/20 blur-3xl" />
          <div className="absolute -top-12 -left-12 h-40 w-40 rounded-full bg-violet-500/15 blur-3xl" />
          <div className="relative flex flex-col gap-5 p-6 sm:flex-row sm:items-end">
            <div className="relative">
              <Avatar className="h-24 w-24 border-4 border-white/80 shadow-lg dark:border-white/10">
                <AvatarFallback className="bg-primary text-primary-foreground text-xl font-semibold">
                  {initials}
                </AvatarFallback>
              </Avatar>
              {photoEditable ? (
                <button
                  aria-label="Change photo"
                  onClick={() =>
                    toast.info(
                      'Photo upload is not available yet — the college has not set up file storage.',
                    )
                  }
                  className="bg-background hover:bg-muted absolute -right-1 -bottom-1 flex h-8 w-8 items-center justify-center rounded-full border shadow-md transition-colors"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <div className="flex-1">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{user.name}</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                {enrolment.semester !== null
                  ? `Semester ${enrolment.semester}`
                  : enrolment.termName}{' '}
                · {enrolment.department} · Roll {user.rollNumber ?? '—'}
              </p>
              <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" /> {user.email}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" /> {user.phone ?? '—'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck
                    className={cn('h-3.5 w-3.5', user.emailVerified && 'text-emerald-500')}
                  />{' '}
                  {user.emailVerified ? 'Verified college account' : 'Email not verified'}
                </span>
              </div>
            </div>
          </div>
        </GlassCard>
      </motion.div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: i * 0.05 }}
          >
            <GlassCard className="flex items-center gap-3 p-4">
              <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl', s.tint)}>
                <s.icon className="h-5 w-5" />
              </span>
              <div className="leading-tight">
                <p className="text-muted-foreground text-xs">{s.label}</p>
                <p className="text-xl font-semibold tracking-tight">{s.value}</p>
              </div>
            </GlassCard>
          </motion.div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Personal details form */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="lg:col-span-2"
        >
          <GlassCard className="p-5 sm:p-6">
            <form onSubmit={handleSave}>
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Personal details
              </p>
              <h2 className="mt-1 text-base font-semibold">Editable profile</h2>
              <p className="text-muted-foreground mt-1 text-xs">{editableCopy}</p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="fname">Full name</Label>
                  <Input id="fname" defaultValue={user.name} disabled />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="roll">Roll number</Label>
                  <Input id="roll" defaultValue={user.rollNumber ?? '—'} disabled />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="email2">Email</Label>
                  <Input id="email2" type="email" defaultValue={user.email} disabled />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="phone">Phone</Label>
                  <Input
                    id="phone"
                    ref={phoneRef}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    disabled={!phoneEditable}
                    placeholder={phoneEditable ? '+91 …' : 'Your college manages this field'}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="dept">Department</Label>
                  <Input id="dept" defaultValue={enrolment.department} disabled />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="sem">Semester</Label>
                  <Input
                    id="sem"
                    defaultValue={
                      enrolment.semester !== null
                        ? `Semester ${enrolment.semester}`
                        : enrolment.termName
                    }
                    disabled
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="addr">Address</Label>
                  <Input id="addr" defaultValue={user.address ?? '—'} disabled />
                </div>
              </div>
              <div className="mt-5 flex items-center justify-end gap-2 border-t pt-4">
                {dirty ? (
                  <span className="text-muted-foreground mr-auto text-xs">Unsaved changes</span>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDiscard}
                  disabled={!dirty}
                >
                  Discard
                </Button>
                <Button type="submit" size="sm" disabled={!dirty || !phoneEditable || isPending}>
                  {isPending ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </form>
          </GlassCard>
        </motion.div>

        {/* Performance summary */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.15 }}
        >
          <GlassCard className="p-5">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Academic snapshot
            </p>
            <h2 className="mt-1 text-base font-semibold">This semester</h2>
            <ul className="mt-4 space-y-3">
              {data.subjects.map((s) => {
                const danger = s.pct < threshold
                return (
                  <li key={s.code}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="truncate font-medium">{s.name}</span>
                      <span
                        className={cn(
                          'text-xs font-semibold tabular-nums',
                          danger ? 'text-rose-500' : 'text-emerald-500',
                        )}
                      >
                        {s.pct}%
                      </span>
                    </div>
                    <Progress
                      value={s.pct}
                      className={cn('mt-1.5 h-1', danger && '[&>div]:bg-rose-500')}
                    />
                  </li>
                )
              })}
            </ul>

            <div className="text-muted-foreground mt-5 flex items-center gap-2 border-t pt-4 text-xs">
              <GraduationCap className="h-3.5 w-3.5" />
              Joined{' '}
              {new Date(user.createdAt).toLocaleDateString('en-US', {
                month: 'long',
                year: 'numeric',
              })}
            </div>
            <div className="text-muted-foreground mt-2 flex items-center gap-2 text-xs">
              <MapPin className="h-3.5 w-3.5" />
              {user.address ? user.address.split(',')[0] : '—'}
            </div>
          </GlassCard>
        </motion.div>
      </div>
    </div>
  )
}
