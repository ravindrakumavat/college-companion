'use client'

import * as React from 'react'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { Megaphone, Pin, Plus, Search, Trash2 } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { FacultyAnnouncementListItem } from '@/lib/faculty-data'
import { deleteAnnouncement, postAnnouncement } from '@/lib/actions/faculty'
import { runAction } from '@/lib/run-action'
import { useFilterParams } from '@/components/shared/use-filter-params'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Pagination } from '@/components/shared/pagination'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

const CATEGORIES = [
  { value: 'ACADEMIC', label: 'Academic' },
  { value: 'EVENT', label: 'Event' },
  { value: 'PLACEMENT', label: 'Placement' },
  { value: 'ADMIN', label: 'Admin' },
] as const

type CategoryKey = (typeof CATEGORIES)[number]['value']

const categoryStyle: Record<string, string> = {
  ACADEMIC:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  EVENT:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  PLACEMENT:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  ADMIN:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

type ScopeKey = 'SECTION' | 'SUBJECT' | 'DEPARTMENT' | 'COLLEGE'

type AnnouncementsData = {
  items: FacultyAnnouncementListItem[]
  total: number
  totalPages: number
  page: number
  pinnedCount: number
  weekCount: number
}

export type AnnouncementClassOption = {
  subjectId: string
  sectionId: string
  subjectCode: string
  subjectName: string
  sectionName: string
}

export type AnnouncementSubjectOption = {
  subjectId: string
  subjectCode: string
  subjectName: string
}

export function FacultyAnnouncementsView({
  data,
  classes,
  subjects,
  canPostDepartment,
  departmentName,
  canPostCollege,
  canPin,
  isAdmin,
  termName,
  filters,
}: {
  data: AnnouncementsData
  classes: AnnouncementClassOption[]
  subjects: AnnouncementSubjectOption[]
  canPostDepartment: boolean
  departmentName: string | null
  /** College admins post to the whole college (F3). */
  canPostCollege: boolean
  canPin: boolean
  isAdmin: boolean
  termName: string
  filters: { q: string }
}) {
  const router = useRouter()
  const [composeOpen, setComposeOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [category, setCategory] = useState<CategoryKey>('ACADEMIC')
  // A college admin holds no classes, so college scope is their only
  // (and default) target.
  const defaultScope: ScopeKey = classes.length > 0 ? 'SECTION' : 'COLLEGE'
  const [scope, setScope] = useState<ScopeKey>(defaultScope)
  const [targetClass, setTargetClass] = useState('')
  const [targetSubject, setTargetSubject] = useState('')
  const [pinned, setPinned] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<FacultyAnnouncementListItem | null>(null)
  const [isPending, startTransition] = useTransition()
  const { q, setQ } = useFilterParams(filters.q)

  const canPost = classes.length > 0 || canPostDepartment || canPostCollege

  const confirmPost = () => {
    if (!title.trim() || !body.trim()) {
      toast.error('Add a title and body, then try again.')
      return
    }
    const fd = new FormData()
    fd.set('title', title.trim())
    fd.set('body', body.trim())
    fd.set('category', category)
    fd.set('scope', scope)
    if (scope === 'SECTION') {
      const [subjectId, sectionId] = targetClass.split(':')
      if (!subjectId || !sectionId) {
        toast.error('Pick a class to announce to.')
        return
      }
      fd.set('subjectId', subjectId)
      fd.set('sectionId', sectionId)
    } else if (scope === 'SUBJECT') {
      if (!targetSubject) {
        toast.error('Pick a subject to announce to.')
        return
      }
      fd.set('subjectId', targetSubject)
    }
    fd.set('pinned', pinned ? 'true' : 'false')
    startTransition(async () => {
      await runAction(
        () => postAnnouncement(fd),
        (res) => {
          toast.success(res.message)
          setComposeOpen(false)
          setTitle('')
          setBody('')
          setCategory('ACADEMIC')
          setScope(defaultScope)
          setTargetClass('')
          setTargetSubject('')
          setPinned(false)
          router.refresh()
        },
      )
    })
  }

  const confirmDelete = (a: FacultyAnnouncementListItem) => {
    const fd = new FormData()
    fd.set('announcementId', a.id)
    startTransition(async () => {
      await runAction(
        () => deleteAnnouncement(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAdmin ? 'Admin' : 'Faculty'}
        title="Announcements"
        description={
          isAdmin && classes.length === 0
            ? 'College-wide announcements you posted — everyone in the college gets a notification the moment you post.'
            : `Announcements you posted for ${termName} — students in scope get a notification the moment you post.`
        }
        actions={
          canPost ? (
            <Button size="sm" className="gap-1.5" onClick={() => setComposeOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> New announcement
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard
          label="Announcements"
          value={data.total}
          icon={<Megaphone className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Pinned"
          value={data.pinnedCount}
          icon={<Pin className="h-5 w-5" />}
          accent="amber"
          delay={0.05}
        />
        <StatCard
          label="This week"
          value={data.weekCount}
          icon={<Plus className="h-5 w-5" />}
          accent="emerald"
          delay={0.1}
          hint="New announcements"
        />
      </div>

      {!canPost ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            You are not assigned to a class yet, so there is nobody to announce to. Ask your college
            admin to assign you a subject and section.
          </p>
        </GlassCard>
      ) : null}

      {/* Search */}
      <GlassCard className="flex items-center gap-2 p-2">
        <div className="bg-muted flex flex-1 items-center gap-2 rounded-lg px-3">
          <Search className="text-muted-foreground h-4 w-4" />
          <input
            type="search"
            placeholder="Search your announcements by title or body…"
            aria-label="Search your announcements by title or body"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-full bg-transparent text-sm outline-none"
          />
        </div>
      </GlassCard>

      {/* List */}
      <div className="space-y-4">
        {data.items.map((a, i) => (
          <motion.div
            key={a.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: i * 0.04 }}
          >
            <GlassCard className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={cn(categoryStyle[a.category])}>
                      {a.category.charAt(0) + a.category.slice(1).toLowerCase()}
                    </Badge>
                    <Badge variant="secondary" className="rounded-full text-[10px] uppercase">
                      {a.scopeLabel} · {a.targetLabel}
                    </Badge>
                    {a.pinned ? (
                      <Badge
                        variant="outline"
                        className="gap-1 rounded-full border-neutral-500 bg-neutral-500 text-[10px] text-neutral-700 uppercase dark:text-neutral-400"
                      >
                        <Pin className="h-3 w-3" /> Pinned
                      </Badge>
                    ) : null}
                  </div>
                  <h3 className="mt-2 text-base font-semibold">{a.title}</h3>
                  <p className="text-muted-foreground mt-1 line-clamp-3 text-sm leading-relaxed whitespace-pre-wrap">
                    {a.body}
                  </p>
                  <p className="text-muted-foreground mt-2 text-[11px]">
                    {new Date(a.postedAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground h-7 gap-1 px-2 text-xs hover:text-neutral-500"
                  onClick={() => setDeleteTarget(a)}
                  disabled={isPending}
                  aria-label={`Delete “${a.title}”`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </GlassCard>
          </motion.div>
        ))}
        {data.items.length === 0 ? (
          <GlassCard className="p-10 text-center">
            <p className="text-muted-foreground text-sm">
              {canPost
                ? 'No announcements match your search. Post your first one — students in scope are notified immediately.'
                : 'No announcements posted yet.'}
            </p>
          </GlassCard>
        ) : null}
      </div>

      {data.totalPages > 1 ? <Pagination page={data.page} totalPages={data.totalPages} /> : null}

      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New announcement</DialogTitle>
            <DialogDescription>
              Students in scope get a notification the moment you post.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label htmlFor="ann-title">Title</Label>
              <Input
                id="ann-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Mid-semester exam on Friday"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ann-body">Body</Label>
              <Textarea
                id="ann-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="What should students know?"
                rows={4}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Category</Label>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as CategoryKey)}
                  items={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Announce to</Label>
                <Select
                  value={scope}
                  onValueChange={(v) => setScope(v as ScopeKey)}
                  items={{
                    ...(classes.length > 0 ? { SECTION: 'A class', SUBJECT: 'A subject' } : {}),
                    ...(canPostDepartment ? { DEPARTMENT: 'My department' } : {}),
                    ...(canPostCollege ? { COLLEGE: 'Whole college' } : {}),
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {classes.length > 0 ? (
                      <>
                        <SelectItem value="SECTION">A class</SelectItem>
                        <SelectItem value="SUBJECT">A subject</SelectItem>
                      </>
                    ) : null}
                    {canPostDepartment ? (
                      <SelectItem value="DEPARTMENT">My department</SelectItem>
                    ) : null}
                    {canPostCollege ? <SelectItem value="COLLEGE">Whole college</SelectItem> : null}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {scope === 'SECTION' ? (
              <div className="grid gap-1.5">
                <Label>Class</Label>
                <Select
                  value={targetClass}
                  onValueChange={(v) => setTargetClass(v ?? '')}
                  items={classes.map((c) => ({
                    value: `${c.subjectId}:${c.sectionId}`,
                    label: `${c.subjectCode} · Sec ${c.sectionName}`,
                  }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Pick a class" />
                  </SelectTrigger>
                  <SelectContent>
                    {classes.map((c) => (
                      <SelectItem
                        key={`${c.subjectId}:${c.sectionId}`}
                        value={`${c.subjectId}:${c.sectionId}`}
                      >
                        {c.subjectCode} · Sec {c.sectionName} — {c.subjectName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {scope === 'SUBJECT' ? (
              <div className="grid gap-1.5">
                <Label>Subject</Label>
                <Select
                  value={targetSubject}
                  onValueChange={(v) => setTargetSubject(v ?? '')}
                  items={subjects.map((s) => ({
                    value: s.subjectId,
                    label: `${s.subjectCode} — ${s.subjectName}`,
                  }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Pick a subject" />
                  </SelectTrigger>
                  <SelectContent>
                    {subjects.map((s) => (
                      <SelectItem key={s.subjectId} value={s.subjectId}>
                        {s.subjectCode} — {s.subjectName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {scope === 'DEPARTMENT' ? (
              <p className="text-muted-foreground text-xs">
                Goes to every active user of {departmentName ?? 'your department'}.
              </p>
            ) : null}
            {scope === 'COLLEGE' ? (
              <p className="text-muted-foreground text-xs">
                Goes to every active user in the college.
              </p>
            ) : null}
            {canPin ? (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="h-4 w-4 accent-current"
                />
                Pin this announcement to the top
              </label>
            ) : null}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button onClick={confirmPost} disabled={isPending}>
              {isPending ? 'Posting…' : 'Post announcement'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title={deleteTarget ? `Delete “${deleteTarget.title}”?` : 'Delete announcement?'}
        description="The announcement is removed, but students keep the notification it already sent."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (deleteTarget) confirmDelete(deleteTarget)
        }}
      />
    </div>
  )
}
