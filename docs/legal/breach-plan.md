# Breach response plan (Phase 4, D3)

**Draft — pending legal review.** Written before it is needed.
Owner: Ravindra (sole operator today). Review after any incident
and at least yearly.

## What counts as a breach

Unauthorised access to, disclosure of, or loss of personal data:
compromised credentials/session tokens, cross-college data leak,
public file exposure, subprocessor breach notice, lost backup, or
ransomware/DB compromise. A failed login attempt or a blocked
probe is an incident to log, not a breach to notify.

## First hour — contain

1. Stop the bleeding: revoke sessions (`sign out everywhere` /
   delete session rows), rotate the implicated secret in Vercel
   (BETTER_AUTH_SECRET rotation signs everyone out), disable the
   affected feature/college (AI kill switch, college suspend),
   or take the deployment down (Vercel rollback / maintenance).
2. Preserve evidence: Vercel runtime logs, audit log export,
   timestamps. Do not wipe anything before copying logs.
3. Start a written timeline (this file's template below).

## Who is notified, in what order

1. **Affected colleges** (Data Fiduciaries) — without undue delay,
   within 72 hours of awareness: what happened, data categories,
   likely consequences, measures taken, contact point.
2. **Data Protection Board of India** — as required under the DPDP
   Act and rules then in force, in coordination with affected
   colleges; initial intimation promptly, detailed report as
   facts firm up.
3. **Affected users** — through their college (and directly where
   we hold contact details and the college agrees): plain-language
   notice of what data, what we did, what they should do (password
   reset forced where credentials are implicated).
4. **Subprocessors** — if the breach is theirs, demand their
   incident report; if ours, notify any whose systems are involved.

## Templates

College notice:

> Subject: Personal data breach notification — College Companion
> On [date/time IST] we became aware of [incident]. Data affected:
> [categories, approx. number of your users]. We have [containment
> measures]. We are investigating [scope] and will update by
> [time]. Contact: [SUPPORT_EMAIL / phone].

User notice (via college):

> We are writing because [plain description]. The information
> involved was [categories]. We have [measures]. As a precaution,
> [reset your password / watch for phishing]. Questions:
> [college contact].

## Aftermath

- Root-cause write-up within 7 days; fix verified in CI where
  code-related; DECISIONS.md entry.
- Rotate every secret that could have been exposed; review access
  list (docs/security.md checklist).
- Update this plan with what was learned.
