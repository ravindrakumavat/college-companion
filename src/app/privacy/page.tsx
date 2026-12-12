import type { Metadata } from 'next'

import { LegalSection, LegalShell } from '@/components/shared/legal-shell'
import { supportEmail } from '@/lib/site'
import { getTenantBrandingFromHost } from '@/lib/tenant-branding'

export const metadata: Metadata = {
  title: 'Privacy policy — College Companion',
  description:
    'How College Companion collects, uses, retains and protects personal data under India’s DPDP Act.',
}

// Privacy policy (Phase 4, D3). DPDP-first draft: the college is
// the Data Fiduciary for its students'/staff data; College
// Companion processes it on the college's instructions. Draft until
// legal review — see the footer note in LegalShell.

export default async function PrivacyPage() {
  const tenant = await getTenantBrandingFromHost()
  const support = tenant?.supportEmail ?? supportEmail()
  return (
    <LegalShell title="Privacy policy" updated="12 December 2026" tenant={tenant}>
      <LegalSection heading="Who we are">
        <p>
          College Companion is a campus platform colleges use for attendance, assignments,
          timetable, complaints and notifications. For the personal data of a college&apos;s
          students and staff, <strong>your college is the Data Fiduciary</strong> under India&apos;s
          Digital Personal Data Protection Act, 2023 (DPDP Act) and College Companion acts as its{' '}
          <strong>Data Processor</strong>, handling data only to provide the service to your
          college. For account data we collect directly (for example, a college admin&apos;s
          sign-in), we act as fiduciary for that limited purpose.
        </p>
      </LegalSection>

      <LegalSection heading="What we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Identity &amp; contact:</strong> name, college email, roll number, phone and
            address if your college provides them, department, roles.
          </li>
          <li>
            <strong>Academic records:</strong> enrolments, attendance, assignment submissions,
            grades (visible to you only once released), timetable, notes you upload.
          </li>
          <li>
            <strong>Support records:</strong> complaints you raise, replies, and their status
            history.
          </li>
          <li>
            <strong>Account security:</strong> password hash (never the password), two-factor secret
            if you enable it, session records including IP address and browser user-agent,
            failed-login counters.
          </li>
          <li>
            <strong>Notifications:</strong> your preferences, in-app notifications, email/push
            delivery decisions, and a push subscription for each device you enable.
          </li>
          <li>
            <strong>AI companion:</strong> if your college enables it, your question and a summary
            of <em>your own</em> records are sent to the AI provider to compose an answer. We store
            only metering data (model, outcome, token counts, your feedback) —{' '}
            <strong>not your question or the answer text</strong>.
          </li>
          <li>
            <strong>Audit trail:</strong> who changed sensitive records (attendance edits, grade
            releases, role grants, support access), kept for accountability.
          </li>
        </ul>
        <p>
          We do not collect data the product does not use: no advertising trackers, no location
          tracking, no contact-list access.
        </p>
      </LegalSection>

      <LegalSection heading="Why we use it">
        <p>
          Only to run your college&apos;s academic operations: signing you in securely, showing your
          timetable and attendance, collecting submissions, releasing grades, routing complaints,
          sending notifications you have not turned off, and answering your AI companion questions
          from your own records. We do not sell personal data and do not use it for advertising.
        </p>
      </LegalSection>

      <LegalSection heading="Cookies">
        <p>
          We use strictly necessary cookies only: a session cookie to keep you signed in and a theme
          preference. No analytics or advertising cookies are set.
        </p>
      </LegalSection>

      <LegalSection heading="Who processes data for us">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Vercel</strong> — application hosting and private file storage (Vercel Blob,
            IAD1 region, Northern Virginia, USA; signed, expiring download links).
          </li>
          <li>
            <strong>Neon</strong> — managed PostgreSQL database, US East region. College data is not
            currently hosted in India.
          </li>
          <li>
            <strong>Resend</strong> — transactional email delivery (invites, password resets,
            notifications you opted into).
          </li>
          <li>
            <strong>Google (Gemini API)</strong> — AI companion answers, only when your college
            enables the companion. Until a paid agreement is in place this runs on Google&apos;s
            free tier with seed/demo data only; a college&apos;s real student data is sent only
            under the terms agreed with that college. We make no claim about Google&apos;s training
            use beyond what Google&apos;s own terms state.
          </li>
        </ul>
        <p>
          Each subprocessor receives only the data its function needs. The list changes only with
          notice to colleges.
        </p>
      </LegalSection>

      <LegalSection heading="How long we keep it">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Academic records (attendance, grades, complaints): kept as your college&apos;s records
            for as long as the college uses the service; they are never deleted by automated jobs.
          </li>
          <li>In-app notifications and email/push delivery logs: 180 days.</li>
          <li>AI companion metering logs: 90 days.</li>
          <li>Audit trail: 2 years.</li>
          <li>Sessions and password-reset tokens: until expiry, then purged.</li>
        </ul>
        <p>
          Backup and restore procedures are documented and scripted; scheduled backups and a tested
          restore drill are being set up before the first paid contract. Backups expire on the same
          policy as the data they contain.
        </p>
      </LegalSection>

      <LegalSection heading="Your rights">
        <p>Under the DPDP Act you may:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Access &amp; export</strong> — download a JSON copy of your own data any time
            from Settings → Your data (once per day).
          </li>
          <li>
            <strong>Correction</strong> — ask your college admin to correct inaccurate records;
            academic corrections follow your college&apos;s process and are audit-logged.
          </li>
          <li>
            <strong>Erasure</strong> — request account deletion from Settings. A college admin
            reviews it; on fulfilment your identity is anonymised and sign-in revoked. Attendance,
            grade and complaint rows are preserved without your identity because they are your
            college&apos;s academic records and other people&apos;s history depends on them.
          </li>
          <li>
            <strong>Grievance</strong> — write to{' '}
            <a className="underline" href={`mailto:${support}`}>
              {support}
            </a>
            . We respond within 30 days. If unresolved, you may complain to the Data Protection
            Board of India.
          </li>
          <li>
            <strong>Withdraw consent</strong> — where processing rests on your consent (for example
            push notifications), you can withdraw it in Settings at any time.
          </li>
        </ul>
      </LegalSection>

      <LegalSection heading="Security">
        <p>
          Role- and college-scoped access on every request, two-factor authentication for staff,
          login lockout and rate limits, encrypted transport, private file storage with signed URLs,
          content-verified uploads, security headers, and an audit trail for sensitive changes —
          including any platform support access, which is time-boxed, reasoned, and visible to your
          college. No system is perfectly secure; if a breach affecting your data occurs, we notify
          affected colleges and, where required, the Data Protection Board and affected users
          without undue delay.
        </p>
      </LegalSection>

      <LegalSection heading="Children">
        <p>
          College Companion is provided through colleges to their enrolled students and staff. Where
          a student is under 18, the college is responsible for verifiable parental consent under
          the DPDP Act before the account is used.
        </p>
      </LegalSection>

      <LegalSection heading="Changes">
        <p>
          Material changes are announced to colleges before they take effect, and the date above is
          updated.
        </p>
      </LegalSection>
    </LegalShell>
  )
}
