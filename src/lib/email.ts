import 'server-only'

// Transactional + notification email (Phase 1 auth emails; Phase 3 C2
// notification channel). Resend free tier via plain HTTPS fetch — no
// SDK dependency, key from RESEND_API_KEY server-side only.
//
// Honesty rules (locked Phase 1/3):
// - Missing RESEND_API_KEY never pretends a send happened. sendEmail
//   returns status 'logged' (the message is composed and logged
//   instead of sent) so notification flows still work in staging and
//   the delivery log records LOGGED, not SENT.
// - sendAuthEmail keeps the Phase 1 contract on top of that: in
//   production a logged-instead-of-sent auth email THROWS, because
//   invite/reset callers must tell the user the email could not be
//   sent (PR #29). In development it logs the link so flows can be
//   tested without an account.

import { DEFAULT_BRANDING, productNameOf, resolveEmailFrom, type CollegeBranding } from './branding'

const RESEND_API_URL = 'https://api.resend.com/emails'

/** Canonical sender var is EMAIL_FROM (Phase 3); RESEND_FROM_EMAIL is
 * the Phase 1 name, still read as a fallback so existing deployments
 * keep working. Default is Resend's shared onboarding sender, which
 * works on the free tier before a domain is verified. */
function fromAddress(branding: CollegeBranding = DEFAULT_BRANDING): string {
  // Per-tenant sender (E3): honoured only when the platform has
  // verified the college's domain; otherwise the global sender.
  return resolveEmailFrom({
    branding,
    globalFrom: process.env.EMAIL_FROM ?? process.env.RESEND_FROM_EMAIL,
  })
}

/** Whether email can actually be sent. Callers that report "email
 * sent" to the user must check this first: Better Auth's
 * requestPasswordReset deliberately never throws (it must not reveal
 * whether an account exists), so a missing RESEND_API_KEY would
 * otherwise be reported as a successful send. */
export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY)
}

export type SendEmailResult =
  | { status: 'sent'; providerId: string | null }
  | { status: 'logged'; reason: string }
  | { status: 'failed'; reason: string }

/** Send one email, or log it when no key is configured. Never throws:
 * channel failures must not fail the action that triggered them —
 * callers record the returned status in the delivery log. */
export async function sendEmail({
  to,
  subject,
  html,
  text,
  branding,
}: {
  to: string
  subject: string
  html: string
  text: string
  /** Tenant branding for the sender identity (E3); omitted = global. */
  branding?: CollegeBranding
}): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.log(`[email:logged] to=${to} subject=${subject}\n${text}`)
    return { status: 'logged', reason: 'RESEND_API_KEY not configured — logged instead of sent.' }
  }
  // Resend free tier allows 2 requests/second; a college-wide
  // announcement bursts past that and gets 429s (seen live
  // 2026-12-11: 15 of 25 FAILED 429). Retry 429 with backoff.
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(RESEND_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: fromAddress(branding), to, subject, html, text }),
        signal: AbortSignal.timeout(15000),
      })
      if (response.status === 429 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)))
        continue
      }
      if (!response.ok) {
        // Provider error bodies can echo request details; record only
        // the status, never the body or the key. Note: 403 from the
        // shared onboarding@resend.dev sender means the recipient is
        // not the Resend account owner — real sending needs a
        // verified domain (EMAIL_FROM).
        return { status: 'failed', reason: `Resend responded ${response.status}.` }
      }
      const data = (await response.json().catch(() => null)) as { id?: string } | null
      return { status: 'sent', providerId: data?.id ?? null }
    } catch (error) {
      return {
        status: 'failed',
        reason:
          error instanceof Error
            ? `Resend request failed: ${error.message}`
            : 'Resend request failed.',
      }
    }
  }
}

/** Auth email (verification / reset / invite) with Phase 1 honesty:
 * throws when the email could not actually be sent in production, so
 * callers warn instead of claiming success. Returns the send result
 * so the caller can write a delivery-log row. */
export async function sendAuthEmail(input: {
  to: string
  subject: string
  html: string
  text: string
  branding?: CollegeBranding
}): Promise<SendEmailResult> {
  const result = await sendEmail(input)
  if (result.status === 'failed') {
    throw new Error(`Could not send auth email: ${result.reason}`)
  }
  if (result.status === 'logged' && process.env.NODE_ENV === 'production') {
    throw new Error('RESEND_API_KEY is not set — cannot send auth email in production.')
  }
  return result
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

// Email footer carries the tenant's product name + support inbox
// when branded (E3); the platform name stays as the processor line
// unless the college hides it is a shell concern, not email —
// recipients must always be able to tell who sent this.
const layout = (title: string, body: string, branding: CollegeBranding = DEFAULT_BRANDING) => {
  const product = escapeHtml(productNameOf(branding))
  const support = branding.supportEmail
    ? ` Questions: <a href="mailto:${escapeHtml(branding.supportEmail)}">${escapeHtml(branding.supportEmail)}</a>.`
    : ''
  return `<!doctype html>
<html><body style="font-family:system-ui,sans-serif;color:#111827;max-width:560px;margin:0 auto;padding:24px">
<h1 style="font-size:20px">${title}</h1>
${body}
<p style="color:#6b7280;font-size:13px">${product} — if you did not ask for this, ignore this email.${support}</p>
</body></html>`
}

/** Shared layout for notification + digest emails (C2). */
export function notificationEmailLayout(
  title: string,
  bodyHtml: string,
  branding?: CollegeBranding,
): string {
  return layout(title, bodyHtml, branding)
}

type AuthEmailInput = {
  name: string
  url: string
  isInvite: boolean
}

// ONE builder for both auth emails. The kind picks the copy, the invite
// flag picks the activation variant — the subject, title, intro, link
// label and expiry text all derive from those two inputs.
function authEmail({
  kind,
  name,
  url,
  isInvite,
}: AuthEmailInput & { kind: 'verification' | 'reset' }) {
  const title =
    kind === 'verification'
      ? isInvite
        ? `You've been invited, ${name}`
        : `Welcome, ${name}`
      : isInvite
        ? `You've been invited, ${name}`
        : `Reset your password, ${name}`
  const intro =
    kind === 'verification'
      ? isInvite
        ? 'Your college admin created a College Companion account for you. Verify your email to activate it — you will set your password right after:'
        : 'Please verify your college email to finish setting up your account:'
      : isInvite
        ? 'Your college admin created a College Companion account for you. Set your password to activate it:'
        : 'You asked to reset your College Companion password. Use the link below to choose a new one:'
  const linkLabel = kind === 'verification' ? 'Verify my email' : 'Set my password'
  const expiry = kind === 'verification' ? '24 hours' : '1 hour'
  const subject = isInvite
    ? 'Activate your College Companion account'
    : kind === 'verification'
      ? 'Verify your College Companion email'
      : 'Reset your College Companion password'
  return {
    subject,
    html: layout(
      title,
      `<p>${intro}</p>
<p><a href="${url}">${linkLabel}</a></p>
<p style="color:#6b7280;font-size:13px">This link expires in ${expiry}. If the button does not work, paste this address into your browser:<br>${url}</p>`,
    ),
    text: `${title}\n\n${intro}\n${url}\n\nThis link expires in ${expiry}.`,
  }
}

export function verificationEmail(input: AuthEmailInput) {
  return authEmail({ kind: 'verification', ...input })
}

export function resetPasswordEmail(input: AuthEmailInput) {
  return authEmail({ kind: 'reset', ...input })
}
