'use client'

import * as React from 'react'
import { useMemo, useState } from 'react'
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
  Upload,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { notes as initialNotes, type NoteEntry } from '@/lib/mock-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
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

const typeIcon: Record<NoteEntry['type'], React.ElementType> = {
  pdf: FileText,
  doc: FileType,
  slides: Presentation,
}

const typeTint: Record<NoteEntry['type'], string> = {
  pdf: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  doc: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
  slides: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
}

type SortKey = 'recent' | 'name' | 'size'

export default function NotesPage() {
  const [subject, setSubject] = useState<string>('all')
  const [q, setQ] = useState('')
  const [notes, setNotes] = useState(initialNotes)
  const [sort, setSort] = useState<SortKey>('recent')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadSubject, setUploadSubject] = useState('')
  const [uploadType, setUploadType] = useState<NoteEntry['type']>('pdf')
  const [uploadFileName, setUploadFileName] = useState<string | null>(null)

  const subjectsList = useMemo(() => Array.from(new Set(notes.map((n) => n.subject))), [notes])

  const visible = useMemo(() => {
    const filtered = notes
      .filter((n) => (subject === 'all' ? true : n.subject === subject))
      .filter((n) => n.title.toLowerCase().includes(q.toLowerCase()))
    const sorted = filtered.slice()
    if (sort === 'name') sorted.sort((a, b) => a.title.localeCompare(b.title))
    else if (sort === 'size') sorted.sort((a, b) => parseFloat(b.size) - parseFloat(a.size))
    else sorted.sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt))
    return sorted
  }, [notes, subject, q, sort])

  const handleDownload = (n: NoteEntry) => {
    const blob = new Blob([`Mock note content for "${n.title}" (${n.subject}).`], {
      type: 'text/plain',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${n.title}.txt`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Downloading “${n.title}”`)
  }

  const confirmUpload = () => {
    if (!uploadTitle.trim() || !uploadSubject) {
      toast.error('Please add a title and a subject.')
      return
    }
    const next: NoteEntry = {
      id: `note-${Date.now()}`,
      title: uploadTitle.trim(),
      subject: uploadSubject,
      size: '1.0 MB',
      uploadedBy: 'Aarav Mehta',
      uploadedAt: new Date().toISOString().slice(0, 10),
      pages: 6,
      type: uploadType,
    }
    setNotes((arr) => [next, ...arr])
    toast.success('Notes uploaded and shared with your class.')
    setUploadOpen(false)
    setUploadTitle('')
    setUploadSubject('')
    setUploadType('pdf')
    setUploadFileName(null)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Notes & resources"
        title="Your shared library, beautifully organised"
        description="Upload your own notes, find what your classmates shared. Everything searchable, every subject sorted."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => toast.info('Tip: use the pills below to filter by subject.')}
            >
              <Filter className="h-3.5 w-3.5" /> Subjects
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => setUploadOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Upload notes
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total notes" value={notes.length} icon={Layers} accent="blue" />
        <StatCard
          label="Subjects"
          value={subjectsList.length}
          icon={FolderOpen}
          accent="cyan"
          delay={0.05}
        />
        <StatCard
          label="Uploaded by you"
          value={notes.filter((n) => n.uploadedBy === 'Aarav Mehta').length}
          icon={Upload}
          accent="emerald"
          delay={0.1}
        />
        <StatCard
          label="This week"
          value="4"
          icon={Plus}
          accent="violet"
          delay={0.15}
          hint="New notes added"
        />
      </div>

      {/* Subject pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSubject('all')}
          className={cn(
            'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
            subject === 'all'
              ? 'bg-primary text-primary-foreground border-primary'
              : 'border-border/60 hover:bg-muted text-muted-foreground',
          )}
        >
          All notes
        </button>
        {subjectsList.map((s) => (
          <button
            key={s}
            onClick={() => setSubject(s)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              subject === s
                ? 'bg-primary text-primary-foreground border-primary'
                : 'border-border/60 hover:bg-muted text-muted-foreground',
            )}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Search */}
      <GlassCard className="flex items-center gap-2 p-2">
        <div className="bg-muted/60 flex flex-1 items-center gap-2 rounded-lg px-3">
          <Search className="text-muted-foreground h-4 w-4" />
          <input
            type="search"
            placeholder="Search notes by title…"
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
            <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <DropdownMenuRadioItem value="recent">Most recent</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="name">Name (A–Z)</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="size">File size</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </GlassCard>

      {/* Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {visible.map((n, i) => {
          const Icon = typeIcon[n.type]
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
                      typeTint[n.type],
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
                  {n.pages} pages · {n.size}
                </p>
                <div className="mt-auto flex items-center justify-between pt-4">
                  <p className="text-muted-foreground truncate text-[11px]">by {n.uploadedBy}</p>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-primary h-7 gap-1 px-2 text-xs opacity-80 group-hover:opacity-100"
                    onClick={() => handleDownload(n)}
                  >
                    <Download className="h-3.5 w-3.5" /> Get
                  </Button>
                </div>
              </GlassCard>
            </motion.div>
          )
        })}
        {visible.length === 0 ? (
          <GlassCard className="col-span-full p-10 text-center">
            <p className="text-muted-foreground text-sm">No notes match your search.</p>
          </GlassCard>
        ) : null}
      </div>

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Upload notes</DialogTitle>
            <DialogDescription>
              Share helpful notes with your classmates. Visible to your batch only.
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
                <Select value={uploadSubject} onValueChange={(v) => setUploadSubject(v ?? '')}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Pick a subject" />
                  </SelectTrigger>
                  <SelectContent>
                    {subjectsList.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Type</Label>
                <Select
                  value={uploadType}
                  onValueChange={(v) => setUploadType(v as NoteEntry['type'])}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pdf">PDF</SelectItem>
                    <SelectItem value="doc">Doc</SelectItem>
                    <SelectItem value="slides">Slides</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="note-file">File</Label>
              <label
                htmlFor="note-file"
                className="border-border/60 hover:border-primary/40 hover:bg-primary/[0.03] flex h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-sm transition-colors"
              >
                <Paperclip className="text-muted-foreground h-4 w-4" />
                <span className="text-muted-foreground text-xs">
                  {uploadFileName ?? 'Click to attach a file'}
                </span>
                <Input
                  id="note-file"
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) {
                      setUploadFileName(f.name)
                      if (!uploadTitle) setUploadTitle(f.name.replace(/\.[^.]+$/, ''))
                    }
                  }}
                />
              </label>
            </div>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button onClick={confirmUpload}>Upload</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
