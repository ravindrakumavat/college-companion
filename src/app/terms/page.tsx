import type { Metadata } from 'next'

import { LegalSection, LegalShell } from '@/components/shared/legal-shell'
import { supportEmail } from '@/lib/site'
import { getTenantBrandingFromHost } from '@/lib/tenant-branding'

export const metadata: Metadata = {
  title: 'Terms of use — College Companion',
  description: 'Terms for using College Companion through your college.',
}

// Terms of use (Phase 4, D3). Draft until legal review — see the
// footer note in LegalShell.

export default async function TermsPage() {
  const tenant = await getTenantBrandingFromHost()
  const support = tenant?.supportEmail ?? supportEmail()
  return (
    <LegalShell title="Terms of use" updated="12 December 2026" tenant={tenant}>
      <LegalSection heading="The service">
        <p>
          College Companion is provided to colleges, who invite their students and staff. Your
          account exists because your college created it; there is no open public registration. Your
          college controls its data and decides who has access and with what role.
        </p>
      </LegalSection>

      <LegalSection heading="Your account">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Keep your password and two-factor codes to yourself; activity under your account is
            yours.
          </li>
          <li>
            Tell your college admin immediately if you suspect someone else has signed in as you.
          </li>
          <li>Staff and admin accounts must use two-factor authentication.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="Acceptable use">
        <ul className="list-disc space-y-1 pl-5">
          <li>Use the service for your college&apos;s academic purposes.</li>
          <li>
            Do not attempt to access another person&apos;s or another college&apos;s data, probe or
            disrupt the service, or upload malicious files. Uploads are content-checked and may be
            rejected.
          </li>
          <li>
            Do not submit work that is not yours where your college&apos;s academic-integrity rules
            forbid it; those rules are your college&apos;s, and violations are handled by your
            college.
          </li>
          <li>Complaints and notes must not harass or defame others.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="Academic records">
        <p>
          Attendance, grades and complaint records are your college&apos;s records. Grades are
          visible to students only once released by faculty. Corrections follow your college&apos;s
          process and are audit-logged. Deleting your account anonymises your identity; it does not
          erase the college&apos;s academic history.
        </p>
      </LegalSection>

      <LegalSection heading="AI companion">
        <p>
          Where your college enables it, the AI companion answers from your own records only and
          labels its answers as AI-generated. It can be wrong — verify anything important against
          the underlying record or with your faculty. It is not a substitute for academic, medical
          or counselling advice. Usage is capped per user and per college.
        </p>
      </LegalSection>

      <LegalSection heading="Availability">
        <p>
          We work to keep the service available and your data safe — backup and restore procedures
          are documented and scripted, with scheduled backups being set up before the first paid
          contract — but we do not promise uninterrupted access. Planned maintenance is announced to
          colleges in advance where practical. Notification email and push depend on third-party
          delivery services and your device settings.
        </p>
      </LegalSection>

      <LegalSection heading="Suspension and termination">
        <p>
          Your college may deactivate your account (for example when you leave). We may suspend a
          college that breaches its agreement with us; its data is retained read-only for export
          rather than deleted on day one. Data export and deletion rights are described in the{' '}
          <a className="underline" href="/privacy">
            privacy policy
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection heading="Liability">
        <p>
          To the extent permitted by law, College Companion is not liable for indirect or
          consequential loss arising from use of the service. Nothing in these terms limits
          liability that cannot be limited under Indian law. Commercial terms between us and a
          college (fees, service levels, liability caps) live in that college&apos;s agreement,
          which prevails over these terms where they conflict.
        </p>
      </LegalSection>

      <LegalSection heading="Governing law">
        <p>
          These terms are governed by the laws of India. Questions:{' '}
          <a className="underline" href={`mailto:${support}`}>
            {support}
          </a>
          .
        </p>
      </LegalSection>
    </LegalShell>
  )
}
