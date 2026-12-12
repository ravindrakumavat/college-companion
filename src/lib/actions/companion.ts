'use server'

import { z } from 'zod'

import { requireAuth } from '@/lib/auth-server'
import { prisma } from '@/lib/prisma'
import { AI_QUESTION_MAX_CHARS, askCompanion } from '@/lib/ai/companion'
import type { ActionResult } from '@/lib/action-result'

// AI companion Server Actions (Phase 3, C1). Same house contract:
// auth check outside the try, Zod on every input, { ok, message }
// plus the answer payload on success. All enforcement (kill switch,
// caps, own-data context) lives in src/lib/ai/companion.ts — these
// actions only authenticate and validate shape.

export type AskCompanionResult = ActionResult & {
  answer?: string
  requestId?: string
  remainingToday?: number
}

const askSchema = z.object({
  question: z.string().trim().min(1).max(AI_QUESTION_MAX_CHARS),
})

export async function askCompanionAction(formData: FormData): Promise<AskCompanionResult> {
  const ctx = await requireAuth()
  try {
    const parsed = askSchema.safeParse({ question: formData.get('question') })
    if (!parsed.success) {
      return {
        ok: false,
        message: `Ask a question of up to ${AI_QUESTION_MAX_CHARS} characters.`,
      }
    }
    const result = await askCompanion(ctx, parsed.data.question)
    if (!result.ok) {
      return { ok: false, message: result.message, remainingToday: result.remainingToday }
    }
    return {
      ok: true,
      message: result.requestId ? 'Answered from your records.' : 'Replied.',
      answer: result.answer,
      // Small talk has no log row, hence no feedback target.
      requestId: result.requestId ?? undefined,
      remainingToday: result.remainingToday,
    }
  } catch (error) {
    console.error('Companion ask failed:', error)
    return { ok: false, message: 'The AI companion is unavailable right now. Please try again.' }
  }
}

const feedbackSchema = z.object({
  requestId: z.string().min(1),
  feedback: z.enum(['HELPFUL', 'REPORTED']),
  note: z.string().trim().max(500).optional(),
})

export async function companionFeedbackAction(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  try {
    const parsed = feedbackSchema.safeParse({
      requestId: formData.get('requestId'),
      feedback: formData.get('feedback'),
      note: formData.get('note') ?? undefined,
    })
    if (!parsed.success) return { ok: false, message: 'That feedback looks incomplete.' }
    if (!ctx.collegeId) return { ok: false, message: 'Feedback is not available here.' }
    // Own row only: the where clause pins user + college, so a
    // forged request id updates nothing.
    const updated = await prisma.aiRequestLog.updateMany({
      where: { id: parsed.data.requestId, userId: ctx.user.id, collegeId: ctx.collegeId },
      data: {
        feedback: parsed.data.feedback,
        feedbackNote: parsed.data.note ?? null,
      },
    })
    if (updated.count === 0) return { ok: false, message: 'That answer could not be found.' }
    return {
      ok: true,
      message:
        parsed.data.feedback === 'REPORTED'
          ? 'Thanks — this answer has been reported for review.'
          : 'Thanks for the feedback.',
    }
  } catch (error) {
    console.error('Companion feedback failed:', error)
    return { ok: false, message: 'Could not save feedback — try again.' }
  }
}
