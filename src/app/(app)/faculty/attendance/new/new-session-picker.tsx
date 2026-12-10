'use client'

import * as React from 'react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export type PickableClass = {
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string
  sectionName: string
}

// Manual session: pick one of the caller's own classes, a date and a
// start time, then the marking sheet loads for that lecture.
export function NewSessionPicker({ classes }: { classes: PickableClass[] }) {
  const router = useRouter()
  const [classKey, setClassKey] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [startTime, setStartTime] = useState('09:00')

  const selected = classes.find((c) => `${c.subjectId}:${c.sectionId}` === classKey)

  const go = () => {
    if (!selected) return
    const params = new URLSearchParams({
      subjectId: selected.subjectId,
      sectionId: selected.sectionId,
      date,
      startTime,
    })
    router.push(`/faculty/attendance/new?${params.toString()}`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty · Mark attendance"
        title="New session"
        description="Pick one of your classes, a date and a start time — the marking sheet lists every enrolled student as present by default."
      />
      <GlassCard className="max-w-xl space-y-5 p-6">
        {classes.length === 0 ? (
          <p className="text-sm leading-relaxed">
            No classes assigned yet — ask your college admin to assign you a subject and section.
          </p>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="class">Class</Label>
              <Select
                value={classKey}
                onValueChange={(v) => setClassKey(v ?? '')}
                items={classes.map((c) => ({
                  value: `${c.subjectId}:${c.sectionId}`,
                  label: `${c.subjectName} · Section ${c.sectionName}`,
                }))}
              >
                <SelectTrigger id="class">
                  <SelectValue placeholder="Choose a class" />
                </SelectTrigger>
                <SelectContent>
                  {classes.map((c) => (
                    <SelectItem
                      key={`${c.subjectId}:${c.sectionId}`}
                      value={`${c.subjectId}:${c.sectionId}`}
                    >
                      {c.subjectName} · Section {c.sectionName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="date">Date</Label>
                <Input
                  id="date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="startTime">Start time</Label>
                <Input
                  id="startTime"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={go} disabled={!selected || !date || !startTime}>
                Open marking sheet
              </Button>
            </div>
          </>
        )}
      </GlassCard>
    </div>
  )
}
