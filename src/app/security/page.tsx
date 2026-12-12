import type { Metadata } from 'next'
import Link from 'next/link'

import { PublicShell } from '@/components/marketing/public-shell'
import { supportEmail } from '@/lib/site'

// Security page (Phase 5, E4). Honest summary of the Phase 4
// hardening work for college IT heads. Rules: only controls that
// exist in code today; no certifications we do not hold; gaps
// stated plainly (pen test + legal review still ahead of the
// first paid contract).

export const metadata: Metadata = {
  title: 'Security — College Companion',
  description:
    'How College Companion protects college data: tenant isolation, two-factor authentication, audit trails, DPDP roles, export and deletion.',
  openGraph: {
    title: 'Security — College Companion',
    description:
      'Tenant isolation, 2FA, audit trails, DPDP roles, data export and deletion — what is enforced today, stated plainly.',
    type: 'website',
  },
}

const sections: { heading: string; body: React.ReactNode }[] = [
  {
    heading: 'Your college’s data stays your college’s',
    body: (
      <>
        <p>
          Every college is a separate tenant. Each request checks the signed-in user’s role{' '}
          <em>and</em> college before touching data, and automated cross-tenant isolation tests run
          in CI on every change — one college cannot read another’s students, attendance or grades.
          Accounts are invite-only: your admin imports or invites staff and students, there is no
          public sign-up, and unreleased grades are invisible to students until faculty release
          them.
        </p>
        <p>
          Under India’s DPDP Act your college is the Data Fiduciary for its students’ and staff
          data; College Companion is the Data Processor and handles data only to run the service for
          your college. The detail is in our{' '}
          <Link href="/privacy" className="underline">
            privacy policy
          </Link>{' '}
          and{' '}
          <Link href="/terms" className="underline">
            terms
          </Link>
          .
        </p>
      </>
    ),
  },
  {
    heading: 'Sign-in and access control',
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Two-factor authentication (TOTP) is required for faculty, HoD and admin accounts.</li>
        <li>
          Per-account lockout after repeated failed sign-ins, plus rate limits on auth endpoints.
        </li>
        <li>
          Five roles — Student, Faculty, HoD, College Admin, Platform Super-Admin — each scoped to
          their department or college; roles are re-read from the database on every request, not
          trusted from the browser.
        </li>
        <li>
          Platform support access is exceptional: time-boxed, requires a written reason, shows a
          banner, is audit-logged, and is visible to your college admin, who can end it.
        </li>
        <li>Sign out everywhere, and session revocation on password change.</li>
        <li>
          Passwords are stored only as salted bcrypt hashes (cost factor 10) — never in plain text,
          and never visible to us or your admins.
        </li>
      </ul>
    ),
  },
  {
    heading: 'Application hardening',
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>
          Enforcing nonce-based Content-Security-Policy, HSTS, frame denial, and the usual security
          headers on every page.
        </li>
        <li>
          Uploaded files are checked by content (magic bytes), not just file name, stored privately,
          and downloaded only through short-lived signed links.
        </li>
        <li>
          Sensitive changes — attendance edits, grade releases, role grants, support access — are
          written to an audit trail your admins can review.
        </li>
        <li>
          Attendance, grade and complaint records are never hard-deleted by the app; corrections
          leave a trail.
        </li>
        <li>
          No advertising trackers or analytics cookies. Strictly necessary cookies only: session and
          theme.
        </li>
        <li>
          Traffic is encrypted in transit (TLS, provided by our hosting platform, Vercel), and the
          database and file storage are encrypted at rest by their providers (Neon and Vercel Blob).
        </li>
      </ul>
    ),
  },
  {
    heading: 'AI companion boundaries',
    body: (
      <p>
        The optional AI companion is off by default for every college and answers only from the
        signed-in user’s own records — a student cannot ask about another student, and adversarial
        prompts are part of our test set. Answers are labelled AI-generated, usage is capped per
        user and per college, and your admin has a kill switch. We store metering data only, not
        question or answer text. Today the companion runs on Google Gemini’s free tier with
        seed/demo data only; a college’s real student data is sent to an AI provider only under the
        terms agreed with that college, and we make no claim about model training beyond what the
        provider’s own terms state. Which provider receives data, and on what terms, is stated in
        the{' '}
        <Link href="/privacy" className="underline">
          privacy policy
        </Link>{' '}
        before any real student data is sent.
      </p>
    ),
  },
  {
    heading: 'Your data rights, built in',
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Every user can export a JSON copy of their own data from Settings.</li>
        <li>
          Deletion requests are reviewed by your college admin; fulfilment anonymises the person and
          revokes sign-in while preserving the college’s academic records.
        </li>
        <li>
          Retention limits are built in — notifications and delivery logs 180 days, AI metering logs
          90 days, audit trail 2 years — enforced by a scheduled job we are enabling as part of
          pre-launch setup. Academic records are never deleted by automated jobs.
        </li>
        <li>
          If a plan lapses, the college keeps read access and export — data is never held hostage or
          deleted for late payment.
        </li>
      </ul>
    ),
  },
  {
    heading: 'Infrastructure and subprocessors',
    body: (
      <>
        <p>
          The app runs on Vercel; the managed PostgreSQL database is on Neon in the US East region,
          and files live in private Vercel Blob storage (IAD1, Northern Virginia, USA) — college
          data is not currently hosted in India, and we will say so plainly until that changes.
          Transactional email is sent via Resend, and the AI companion (only when your college
          enables it) calls Google’s Gemini API. Each subprocessor receives only the data its
          function needs, and the list changes only with notice to colleges — see the{' '}
          <Link href="/privacy" className="underline">
            privacy policy
          </Link>{' '}
          for the current list.
        </p>
        <p>
          On backups, honestly: Neon keeps limited point-in-time history, and our backup/restore
          scripts and runbook exist and are documented — but scheduled backups and a tested restore
          drill are still being set up, and both will be in place before the first paid contract. We
          do not claim a daily backup schedule we have not switched on. Service health is public on
          our{' '}
          <Link href="/status" className="underline">
            status page
          </Link>{' '}
          — a live check, not a cached badge. We do not publish uptime percentages we have not
          measured.
        </p>
      </>
    ),
  },
  {
    heading: 'What we have not done yet',
    body: (
      <p>
        Plainly: College Companion is in pilot stage. We hold no ISO 27001 or SOC 2 certification,
        and we will not claim one. An independent penetration test and external legal review of our
        documents are scheduled before the first paid contract, and our privacy and terms pages are
        marked as drafts until that review. If your college’s IT review needs more detail than this
        page, ask us — we would rather show the actual controls than a badge.
      </p>
    ),
  },
]

export default function SecurityPage() {
  const support = supportEmail()
  return (
    <PublicShell>
      <div className="mx-auto max-w-3xl">
        <p className="text-primary text-xs font-semibold tracking-widest uppercase">Security</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
          Security and privacy, stated plainly.
        </h1>
        <p className="text-muted-foreground mt-3 leading-relaxed">
          What is enforced in the product today, who processes your data, and what is still ahead of
          us. No certifications we do not hold, no numbers we have not measured.
        </p>

        <div className="mt-10 space-y-10">
          {sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-lg font-semibold tracking-tight">{section.heading}</h2>
              <div className="text-muted-foreground [&_strong]:text-foreground mt-2 space-y-3 leading-relaxed">
                {section.body}
              </div>
            </section>
          ))}

          <section>
            <h2 className="text-lg font-semibold tracking-tight">Report a vulnerability</h2>
            <p className="text-muted-foreground mt-2 leading-relaxed">
              Found a security issue? Email{' '}
              <a className="underline" href={`mailto:${support}`}>
                {support}
              </a>{' '}
              with enough detail to reproduce it. Please do not access or modify another college’s
              data while testing. We will acknowledge your report, fix confirmed issues, and credit
              you if you would like. Breach handling follows our documented plan: affected colleges
              are notified without undue delay, and the Data Protection Board and affected users
              where the DPDP Act requires it.
            </p>
          </section>
        </div>
      </div>
    </PublicShell>
  )
}
