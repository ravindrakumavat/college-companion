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
  Filter,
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
import type { NoteListItem } from '@/lib/student-data'
import { deleteNote, uploadNote } from '@/lib/actions/student'
import { runAction } from '@/lib/run-action'
import { useFilterParams } from '@/components/shared/use-filter-params'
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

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
const SCAN_STATUS_LABELS: Record<Exclude<NoteListItem['scanStatus'], 'CLEAN'>, string> = {
  UNSCANNED: 'Not scanned for viruses yet',
  PENDING: 'Virus scan pending',
  INFECTED: 'Flagged by virus scan — download at your own risk',
}

type SortKey = 'recent' | 'name' | 'size'

type NotesData = {
  items: NoteListItem[]
  total: number
  totalPages: number
  page: number
  ownCount: number
  weekCount: number
}

export function NotesView({
  data,
  subjects,
  filters,
}: {
  data: NotesData
  subjects: { id: string; name: string }[]
  filters: { q: string; subjectId: string; sort: SortKey }
}) {
  const router = useRouter()
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadSubject, setUploadSubject] = useState('')
  const [uploadVisibility, setUploadVisibility] = useState<'SECTION' | 'SUBJECT' | 'PRIVATE'>(
    'SECTION',
  )
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [isPending, startTransition] = useTransition()
  const { q, setQ, pushParams } = useFilterParams(filters.q)

  const handleDownload = async (n: NoteListItem) => {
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
      window.location.href = res.url
    } catch {
      toast.error('Download failed — check your connection and try again.')
    }
  }

  const confirmUpload = () => {
    if (!uploadTitle.trim() || !uploadSubject) {
      toast.error('Please add a title and a subject.')
      return
    }
    if (!uploadFile) {
      toast.error('Attach a file to upload.')
      return
    }
    const fd = new FormData()
    fd.set('title', uploadTitle.trim())
    fd.set('subjectId', uploadSubject)
    fd.set('visibility', uploadVisibility)
    fd.set('file', uploadFile)
    startTransition(async () => {
      await runAction(
        () => uploadNote(fd),
        (res) => {
          toast.success(res.message)
          setUploadOpen(false)
          setUploadTitle('')
          setUploadSubject('')
          setUploadVisibility('SECTION')
          setUploadFile(null)
          router.refresh()
        },
      )
    })
  }

  const confirmDelete = (n: NoteListItem) => {
    const fd = new FormData()
    fd.set('noteId', n.id)
    startTransition(async () => {
      await runAction(
        () => deleteNote(fd),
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
        eyebrow="Notes & resources"
        title="Your shared library, beautifully organised"
        description="Upload your own notes, find what your classmates shared. Everything searchable, every subject sorted."
        actions={
          <Button size="sm" className="gap-1.5" onClick={() => setUploadOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Upload notes
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Total notes"
          value={data.total}
          icon={<Layers className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Subjects"
          value={subjects.length}
          icon={<FolderOpen className="h-5 w-5" />}
          accent="cyan"
          delay={0.05}
        />
        <StatCard
          label="Uploaded by you"
          value={data.ownCount}
          icon={<Upload className="h-5 w-5" />}
          accent="emerald"
          delay={0.1}
        />
        <StatCard
          label="This week"
          value={data.weekCount}
          icon={<Plus className="h-5 w-5" />}
          accent="ink"
          delay={0.15}
          hint="New notes added"
        />
      </div>

      {/* Subject pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => pushParams({ subject: undefined, page: '1' })}
          className={cn(
            'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
            filters.subjectId === 'all'
              ? 'bg-primary text-primary-foreground border-primary'
              : 'border-border hover:bg-muted text-muted-foreground',
          )}
        >
          All notes
        </button>
        {subjects.map((s) => (
          <button
            key={s.id}
            onClick={() => pushParams({ subject: s.id, page: '1' })}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              filters.subjectId === s.id
                ? 'bg-primary text-primary-foreground border-primary'
                : 'border-border hover:bg-muted text-muted-foreground',
            )}
          >
            {s.name}
          </button>
        ))}
      </div>

      {/* Search */}
      <GlassCard className="flex items-center gap-2 p-2">
        <div className="bg-muted flex flex-1 items-center gap-2 rounded-lg px-3">
          <Search className="text-muted-foreground h-4 w-4" />
          <input
            type="search"
            placeholder="Search notes by title…"
            aria-label="Search notes by title"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-full bg-transparent text-sm outline-none"
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" className="gap-1.5">
                <Filter className="h-3.5 w-3.5" /> Sort
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>Sort by</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              value={filters.sort}
              onValueChange={(v) => pushParams({ sort: v, page: '1' })}
            >
              <DropdownMenuRadioItem value="recent">Most recent</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="name">Name (A–Z)</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="size">File size</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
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
                <p className="text-primary mt-1 text-xs font-medium">{n.subject}</p>
                <p className="text-muted-foreground mt-2 text-xs">
                  {n.pages ? `${n.pages} pages · ` : ''}
                  {n.sizeLabel}
                </p>
                <p className="text-muted-foreground mt-1 text-[11px] capitalize">
                  {n.visibility.toLowerCase()} ·{' '}
                  {n.visibility === 'PRIVATE' ? 'only you' : 'shared'}
                </p>
                {n.scanStatus !== 'CLEAN' ? (
                  <p className="mt-1 text-[11px] text-neutral-600">
                    {SCAN_STATUS_LABELS[n.scanStatus]}
                  </p>
                ) : null}
                <div className="mt-auto flex items-center justify-between pt-4">
                  <p className="text-muted-foreground truncate text-[11px]">by {n.uploadedBy}</p>
                  <div className="flex items-center gap-1">
                    {n.isOwn ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground h-7 gap-1 px-2 text-xs hover:text-neutral-500"
                        onClick={() => confirmDelete(n)}
                        disabled={isPending}
                        aria-label={`Delete “${n.title}”`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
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
            <p className="text-muted-foreground text-sm">No notes match your search.</p>
          </GlassCard>
        ) : null}
      </div>

      <Pagination page={data.page} totalPages={data.totalPages} />

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Upload notes</DialogTitle>
            <DialogDescription>
              Share helpful notes with your classmates. Choose who can see them.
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
                <Label>Subject</Label>
                <Select
                  value={uploadSubject}
                  onValueChange={(v) => setUploadSubject(v ?? '')}
                  items={subjects.map((s) => ({ value: s.id, label: s.name }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Pick a subject" />
                  </SelectTrigger>
                  <SelectContent>
                    {subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Visible to</Label>
                <Select
                  value={uploadVisibility}
                  onValueChange={(v) => setUploadVisibility(v as 'SECTION' | 'SUBJECT' | 'PRIVATE')}
                  items={{
                    SECTION: 'My section',
                    SUBJECT: 'Subject students',
                    PRIVATE: 'Only me',
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SECTION">My section</SelectItem>
                    <SelectItem value="SUBJECT">Subject students</SelectItem>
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
              {isPending ? 'Uploading…' : 'Upload'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
