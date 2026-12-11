'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'

import { promoteStudents } from '@/lib/actions/admin'
import { runAction } from '@/lib/run-action'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

// "Promote to next term" (Phase 2, A2). The admin picks a source
// term, a target term, and a section (or a whole batch). Enrolments
// are matched by subject code between the terms; rows that already
// exist are skipped and reported, subjects with no same-code match
// are listed as unmapped. The action's result message carries the
// full summary and is shown on the page as well as in the toast.
export function PromoteForm({
  terms,
  sections,
  batches,
}: {
  terms: { id: string; name: string; isActive: boolean }[]
  sections: { id: string; name: string; label: string }[]
  batches: { id: string; name: string; label: string }[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const activeTerm = terms.find((t) => t.isActive)
  const [sourceTermId, setSourceTermId] = React.useState(activeTerm?.id ?? '')
  const [targetTermId, setTargetTermId] = React.useState('')
  const [scopeType, setScopeType] = React.useState<'section' | 'batch'>('section')
  const [scopeId, setScopeId] = React.useState('')
  const [summary, setSummary] = React.useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)

  const scopeOptions = scopeType === 'section' ? sections : batches
  const sourceTerm = terms.find((t) => t.id === sourceTermId)
  const targetTerm = terms.find((t) => t.id === targetTermId)
  const targetTerms = terms.filter((t) => t.id !== sourceTermId)
  const scopeName = scopeOptions.find((s) => s.id === scopeId)?.label
  const canSubmit =
    sourceTermId !== '' && targetTermId !== '' && scopeId !== '' && sourceTermId !== targetTermId

  const submit = () => {
    const fd = new FormData()
    fd.append('sourceTermId', sourceTermId)
    fd.append('targetTermId', targetTermId)
    fd.append('scopeType', scopeType)
    fd.append('scopeId', scopeId)
    startTransition(() => {
      void runAction(
        () => promoteStudents(fd),
        (result) => {
          setSummary(result.message)
          router.refresh()
        },
      )
    })
  }

  return (
    <GlassCard className="p-4 sm:p-5">
      <h2 className="text-base font-semibold tracking-tight">Promote to next term</h2>
      <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
        Enrols students in the target term for the subject with the same code, same section and same
        batch. Already-enrolled rows are skipped and reported; subjects with no match in the target
        term are listed as unmapped.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="promote-source">From term</Label>
          <Select
            value={sourceTermId}
            onValueChange={(v) => setSourceTermId(v ?? '')}
            items={terms.map((t) => ({
              value: t.id,
              label: `${t.name}${t.isActive ? ' (active)' : ''}`,
            }))}
          >
            <SelectTrigger id="promote-source" className="w-full">
              <SelectValue placeholder="Source term" />
            </SelectTrigger>
            <SelectContent>
              {terms.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                  {t.isActive ? ' (active)' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="promote-target">To term</Label>
          <Select
            value={targetTermId}
            onValueChange={(v) => setTargetTermId(v ?? '')}
            items={terms.map((t) => ({ value: t.id, label: t.name }))}
          >
            <SelectTrigger id="promote-target" className="w-full">
              <SelectValue placeholder="Target term" />
            </SelectTrigger>
            <SelectContent>
              {targetTerms.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="promote-scope-type">Scope</Label>
          <Select
            value={scopeType}
            onValueChange={(v) => {
              setScopeType(v === 'batch' ? 'batch' : 'section')
              setScopeId('')
            }}
            items={{ section: 'One section', batch: 'Whole batch' }}
          >
            <SelectTrigger id="promote-scope-type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="section">One section</SelectItem>
              <SelectItem value="batch">Whole batch</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="promote-scope">{scopeType === 'section' ? 'Section' : 'Batch'}</Label>
          <Select
            value={scopeId}
            onValueChange={(v) => setScopeId(v ?? '')}
            items={scopeOptions.map((s) => ({ value: s.id, label: s.label }))}
          >
            <SelectTrigger id="promote-scope" className="w-full">
              <SelectValue placeholder={scopeType === 'section' ? 'Section' : 'Batch'} />
            </SelectTrigger>
            <SelectContent>
              {scopeOptions.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {targetTerms.length === 0 ? (
        <p className="text-muted-foreground mt-3 text-xs">
          No term to promote into yet — create a second term with the same subject codes first (see
          Structure).
        </p>
      ) : null}
      {summary ? (
        <p className="bg-muted/60 mt-4 rounded-lg px-3 py-2 text-sm leading-relaxed">{summary}</p>
      ) : null}
      <div className="mt-4">
        <Button disabled={!canSubmit || isPending} onClick={() => setConfirmOpen(true)}>
          {isPending ? 'Promoting…' : 'Promote students'}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Promote these students?"
        description={
          sourceTerm && targetTerm && scopeName
            ? `Students in ${scopeType === 'section' ? `section ${scopeName}` : `batch ${scopeName}`} will be enrolled in ${targetTerm.name} for every subject with the same code as in ${sourceTerm.name}.`
            : undefined
        }
        confirmLabel="Promote"
        onConfirm={submit}
      />
    </GlassCard>
  )
}
