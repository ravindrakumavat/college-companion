'use client'

import * as React from 'react'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Download,
  FileText,
  FileType,
  FolderOpen,
  Layers,
  Paperclip,
  Plus,
  Presentation,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type { FacultyNoteListItem } from '@/lib/faculty-data'
import { deleteFacultyNote, uploadFacultyNote } from '@/lib/actions/faculty'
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

const typeIcon: Record<string, React.ElementType> = {
  PDF: FileText,
  DOC: FileType,
  SLIDES: Presentation,
}

const typeTint: Record<string, string> = {
  PDF: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  DOC: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  SLIDES: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
}

// Honest scan label for every non-clean status. CLEAN shows no label.
const SCAN_STATUS_LABELS: Record<Exclude<FacultyNoteListItem['scanStatus'], 'CLEAN'>, string> = {
  UNSCANNED: 'Not scanned for viruses yet',
  PENDING: 'Virus scan pending',
  INFECTED: 'Flagged by virus scan — download at your own risk',
}

const VISIBILITY_LABELS: Record<string, string> = {
  SECTION: 'This class',
  SUBJECT: 'Subject students',
  COLLEGE: 'Whole college',
  PRIVATE: 'Only me',
}

export type FacultyClassOption = {
  subjectId: string
  sectionId: string
  subjectCode: string
  subjectName: string
  sectionName: string
}

type NotesData = {
  items: FacultyNoteListItem[]
  total: number
  totalPages: number
  page: number
  weekCount: number
}

export function FacultyNotesView({
  data,
  classes,
  canUpload,
  termName,
  filters,
}: {
  data: NotesData
  classes: FacultyClassOption[]
  canUpload: boolean
  termName: string
  filters: { q: string }
}) {
  const router = useRouter()
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadClass, setUploadClass] = useState('')
  const [uploadVisibility, setUploadVisibility] = useState<
    'SECTION' | 'SUBJECT' | 'COLLEGE' | 'PRIVATE'
  >('SECTION')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FacultyNoteListItem | null>(null)
  const [isPending, startTransition] = useTransition()
  const { q, setQ } = useFilterParams(filters.q)

  const handleDownload = async (n: FacultyNoteListItem) => {
    if (!n.fileId) {
      toast.error('That note has no file attached.')
      return
    }
    try {
      const res = await fetch(`/api/files/${n.fileId}`)
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        toast.error(body?.error ?? 'Download failed.')
        return
      }
      // fetch follows the redirect to the signed URL; res.url is it.
      window.location.assign(res.url)
    } catch {
      toast.error('Download failed — check your connection and try again.')
    }
  }

  const confirmUpload = () => {
    if (!uploadTitle.trim() || !uploadClass) {
      toast.error('Please add a title and a class.')
      return
    }
    if (!uploadFile) {
      toast.error('Attach a file to upload.')
      return
    }
    const [subjectId, sectionId] = uploadClass.split(':')
    if (!subjectId || !sectionId) {
      toast.error('Pick a class for this note.')
      return
    }
    const fd = new FormData()
    fd.set('title', uploadTitle.trim())
    fd.set('subjectId', subjectId)
    fd.set('sectionId', sectionId)
    fd.set('visibility', uploadVisibility)
    fd.set('file', uploadFile)
    startTransition(async () => {
      await runAction(
        () => uploadFacultyNote(fd),
        (res) => {
          toast.success(res.message)
          setUploadOpen(false)
          setUploadTitle('')
          setUploadClass('')
          setUploadVisibility('SECTION')
          setUploadFile(null)
          router.refresh()
        },
      )
    })
  }

  const confirmDelete = (n: FacultyNoteListItem) => {
    const fd = new FormData()
    fd.set('noteId', n.id)
    startTransition(async () => {
      await runAction(
        () => deleteFacultyNote(fd),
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
        eyebrow="Faculty"
        title="Notes"
        description={`Notes you published for ${termName} — visible to students under the visibility you chose, the moment you publish.`}
        actions={
          canUpload ? (
            <Button size="sm" className="gap-1.5" onClick={() => setUploadOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Publish note
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard
          label="Notes published"
          value={data.total}
          icon={<Layers className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Your classes"
          value={classes.length}
          icon={<FolderOpen className="h-5 w-5" />}
          accent="cyan"
          delay={0.05}
        />
        <StatCard
          label="This week"
          value={data.weekCount}
          icon={<Upload className="h-5 w-5" />}
          accent="emerald"
          delay={0.1}
          hint="New notes published"
        />
      </div>

      {!canUpload ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            You are not assigned to a class yet, so there is nothing to publish notes for. Ask your
            college admin to assign you a subject and section.
          </p>
        </GlassCard>
      ) : null}

      {/* Search */}
      <GlassCard className="flex items-center gap-2 p-2">
        <div className="bg-muted flex flex-1 items-center gap-2 rounded-lg px-3">
          <Search className="text-muted-foreground h-4 w-4" />
          <input
            type="search"
            placeholder="Search your notes by title…"
            aria-label="Search your notes by title"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-full bg-transparent text-sm outline-none"
          />
        </div>
      </GlassCard>

      {/* Grid */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
        {data.items.map((n, i) => {
          const Icon = typeIcon[n.type] ?? FileText
          return (
            <motion.div
              key={n.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: i * 0.03 }}
            >
              <GlassCard interactive className="group flex h-full flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={cn(
                      'flex h-10 w-10 items-center justify-center rounded-xl',
                      typeTint[n.type] ?? typeTint.PDF,
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <Badge variant="secondary" className="rounded-full text-[10px] uppercase">
                    {n.type}
                  </Badge>
                </div>
                <h3 className="mt-3 line-clamp-2 text-sm leading-snug font-semibold">{n.title}</h3>
                <p className="text-primary mt-1 text-xs font-medium">
                  {n.subject}
                  {n.sectionName ? ` · Section ${n.sectionName}` : ''}
                </p>
                <p className="text-muted-foreground mt-2 text-xs">{n.sizeLabel}</p>
                <p className="text-muted-foreground mt-1 text-[11px]">
                  {VISIBILITY_LABELS[n.visibility] ?? n.visibility.toLowerCase()}
                </p>
                {n.scanStatus !== 'CLEAN' ? (
                  <p className="mt-1 text-[11px] text-neutral-600">
                    {SCAN_STATUS_LABELS[n.scanStatus]}
                  </p>
                ) : null}
                <div className="mt-auto flex items-center justify-between pt-4">
                  <p className="text-muted-foreground truncate text-[11px]">
                    {new Date(n.uploadedAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </p>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground h-7 gap-1 px-2 text-xs hover:text-neutral-500"
                      onClick={() => setDeleteTarget(n)}
                      disabled={isPending}
                      aria-label={`Delete “${n.title}”`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-primary h-7 gap-1 px-2 text-xs opacity-80 group-hover:opacity-100"
                      onClick={() => void handleDownload(n)}
                      disabled={!n.fileId}
                    >
                      <Download className="h-3.5 w-3.5" /> Get
                    </Button>
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          )
        })}
        {data.items.length === 0 ? (
          <GlassCard className="col-span-full p-10 text-center">
            <p className="text-muted-foreground text-sm">
              {canUpload
                ? 'No notes match your search. Publish your first one — students in its scope see it immediately.'
                : 'No notes published yet.'}
            </p>
          </GlassCard>
        ) : null}
      </div>

      {data.totalPages > 1 ? <Pagination page={data.page} totalPages={data.totalPages} /> : null}

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Publish a note</DialogTitle>
            <DialogDescription>
              Share a note with your class. Students in its scope see it immediately.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label htmlFor="note-title">Title</Label>
              <Input
                id="note-title"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g. Lex & Yacc cheat-sheet"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Class</Label>
                <Select
                  value={uploadClass}
                  onValueChange={(v) => setUploadClass(v ?? '')}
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
              <div className="grid gap-1.5">
                <Label>Visible to</Label>
                <Select
                  value={uploadVisibility}
                  onValueChange={(v) =>
                    setUploadVisibility(v as 'SECTION' | 'SUBJECT' | 'COLLEGE' | 'PRIVATE')
                  }
                  items={{
                    SECTION: 'This class',
                    SUBJECT: 'Subject students',
                    COLLEGE: 'Whole college',
                    PRIVATE: 'Only me',
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SECTION">This class</SelectItem>
                    <SelectItem value="SUBJECT">Subject students</SelectItem>
                    <SelectItem value="COLLEGE">Whole college</SelectItem>
                    <SelectItem value="PRIVATE">Only me</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="note-file">File</Label>
              <label
                htmlFor="note-file"
                className="border-border hover:border-foreground hover:bg-primary/[0.03] flex h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-sm transition-colors"
              >
                <Paperclip className="text-muted-foreground h-4 w-4" />
                <span className="text-muted-foreground text-xs">
                  {uploadFile
                    ? uploadFile.name
                    : 'Click to attach a PDF, doc or slides (max 10 MB)'}
                </span>
                <Input
                  id="note-file"
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) {
                      setUploadFile(f)
                      if (!uploadTitle) setUploadTitle(f.name.replace(/\.[^.]+$/, ''))
                    }
                  }}
                />
              </label>
            </div>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button onClick={confirmUpload} disabled={isPending}>
              {isPending ? 'Publishing…' : 'Publish'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title={deleteTarget ? `Delete “${deleteTarget.title}”?` : 'Delete note?'}
        description="The note and its file are removed for everyone in its scope. This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (deleteTarget) confirmDelete(deleteTarget)
        }}
      />
    </div>
  )
}
