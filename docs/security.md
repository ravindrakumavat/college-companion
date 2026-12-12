# Security posture

Phase 4, D2 (2026-12-12). What is enforced in code, what is
configured, and what Ravindra must confirm on the accounts.
Companion to DECISIONS.md (locked choices) and
docs/permissions-matrix.md (who may do what).

## Security headers

Set on every route in `next.config.ts` (`headers()`), except CSP:

- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  (no `preload` until varsiq.in is attached and HTTPS-only is
  confirmed everywhere — preload is effectively irreversible).
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` denying camera, microphone, geolocation,
  payment, usb, bluetooth, serial, midi, display-capture (the app
  uses none of them; push notifications are not governed by it).
- `Cross-Origin-Opener-Policy: same-origin`

### Content-Security-Policy (nonce-based, enforcing)

Set per request in `src/proxy.ts` following the Next 16 CSP guide.
Proxy mints a fresh nonce; Next stamps it on framework/page scripts
during SSR. The root layout calls `connection()` so every page
renders dynamically — a static page cannot carry the request nonce
and its inline scripts would be blocked. Authed pages already read
the session; the cost is that landing/login lose static caching.

```
default-src 'self';
script-src 'self' 'nonce-<per-request>' 'strict-dynamic';
style-src 'self' 'unsafe-inline';
img-src 'self' blob: data: https://*.blob.vercel-storage.com;
font-src 'self' data:;
connect-src 'self';
worker-src 'self';
manifest-src 'self';
media-src 'self' blob:;
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none';
upgrade-insecure-requests
```

Notes:

- `style-src 'unsafe-inline'` is required: React style attributes
  and framer-motion set inline styles, and a nonce cannot cover
  style _attributes_. Script execution — the XSS vector that
  matters — is nonce + `strict-dynamic` only, no `unsafe-inline`,
  no `unsafe-eval` in production (dev adds `unsafe-eval` for React
  debugging, per the Next guide).
- `img-src` allows the Vercel Blob host family for signed file
  URLs. The college logo is served same-origin
  (`/api/college/logo`); downloads redirect to a 5-minute signed
  Blob URL (a navigation, not governed by `img-src`).
- `connect-src 'self'`: Server Actions, the auth API and push
  subscription are all same-origin. There are no third-party
  scripts, analytics or fonts (next/font self-hosts).
- API routes are outside the proxy matcher, so API responses carry
  the `next.config.ts` headers but no CSP — they return JSON/files,
  not HTML. File downloads rely on `nosniff` + the stored content
  type + magic-byte verification at upload (below).
- Verified locally with a production build (`next build` +
  `next start`): headers present, login/landing HTML carries the
  nonce on its scripts. Only a real browser can prove zero console
  CSP violations on every interactive page — check the console on
  first live deploy, especially timetable (inline positioning),
  charts and the companion sheet.

## Rate limits

### Auth endpoints (Better Auth)

Better Auth's limiter is enabled in production by default, keyed by
IP + path — with special rules of **3 sign-ins per 10 s per IP** and
3 reset emails per 60 s per IP. Behind a college NAT (a lab or
hostel on one public IP) that locks out legitimate students, so
`src/lib/auth.ts` overrides with generous per-IP flood guards:

| Path                       | Limit      |
| -------------------------- | ---------- |
| `/sign-in/email`           | 300 / 60 s |
| `/sign-up/email`           | 60 / 60 s  |
| `/request-password-reset`  | 30 / 60 s  |
| `/send-verification-email` | 30 / 60 s  |
| `/change-password`         | 60 / 60 s  |
| `/two-factor/verify-totp`  | 120 / 60 s |
| everything else (auth API) | 300 / 60 s |

The real brute-force defence is per-account and NAT-proof: the
DB-backed lockout (5 failed logins → 15-minute lock, enforced in
`hooks.before`, audited). Per-IP limits only blunt flooding.
Storage is in-memory, i.e. per serverless instance on Vercel —
weaker than global, accepted: database storage needs a `RateLimit`
model + migration and a DB write per auth request. Revisit if abuse
is observed. Client IP comes from `x-forwarded-for` (set by Vercel;
Better Auth's default header).

### AI companion

Hard caps are DB-counted (20/user/day, ≤200/college/day — Phase 3).
D2 adds a per-IP burst guard in `askCompanion`: 30 questions/minute
per IP per instance (`src/lib/rate-limit.ts`), set well above
classroom-NAT use; it only blunts a script hammering the endpoint.
Refusals use the existing quota message and do not burn daily quota.

## CSRF and CORS

- **Server Actions** (all mutations): Next.js verifies the `Origin`
  header against the host for Server Action POSTs and rejects
  cross-origin invocations; action IDs are unguessable build-time
  references. No custom CSRF token is needed on top.
- **Auth API** (`/api/auth/*`): Better Auth checks origin against
  `baseURL`/trusted origins for cookie-authenticated requests.
  Session cookies are httpOnly, `SameSite=Lax` (Better Auth
  default), `Secure` in production.
- **Other API routes** (`/api/files/[id]`, `/api/college/logo`,
  calendar feed, cron): GET-only or bearer-secret (cron), each
  re-verifies session + role + `college_id` server-side. The
  calendar feed token is HMAC-signed and rotatable.
- **CORS**: there are no cross-origin API consumers, so no
  `Access-Control-Allow-*` headers are emitted anywhere — browsers
  deny cross-origin reads by default. If a mobile app or partner
  integration ever needs CORS, allowlist exact origins per route;
  never `*` with credentials.

## Uploads

Every upload path (assignment attachments, submissions, notes,
college logo) goes through `validateUploadContent`
(`src/lib/files/storage.ts`):

1. Size ≤ 10 MB, non-empty.
2. Claimed MIME type (browser-reported, extension fallback) must be
   on the per-kind allowlist (PDF/Word/PPT for notes and
   attachments; + ZIP/PNG/JPEG for submissions; PNG/JPEG/WebP for
   the logo). `.txt` is rejected.
3. **Magic-byte verification** (`src/lib/files/sniff.ts`): content
   must match the claimed type. ZIP-container types (zip/docx/pptx)
   and OLE2 types (doc/ppt) are accepted as families — they cannot
   be told apart by header alone and are inert when opened as
   documents.

Files live in a private Blob store under per-college prefixes;
downloads mint 5-minute signed URLs after a permission check.
Malware scanning is still a provider plug-in (`src/lib/files/
scan.ts`); until Ravindra picks a provider, files are labelled
UNSCANNED in the UI — never presented as scanned. CSV imports are
parsed, never stored or executed, and validated row-by-row.

## Dependencies and secrets

- `.github/dependabot.yml`: weekly npm (grouped minor/patch) +
  GitHub Actions updates. Exact pins (better-auth 1.7.30, prisma
  7.10.1, next 16.2.6, react 19.2.4, @vercel/blob 2.9.0,
  papaparse 5.7.1, web-push 4.0.0, zod 4.6.7) are deliberate —
  review those PRs against DECISIONS.md; nothing auto-merges.
- `npm audit`: the audit endpoint was policy-blocked in the build
  environment where D2 was implemented (registry proxy returned
  403), so no audit result is claimed here. Add to CI (workflow
  file change is Ravindra's paste in the GitHub web UI):

  ```yaml
  - name: Dependency audit
    run: npm audit --audit-level=high
  ```

  Note `npm audit` fails on any high/critical with or without a
  fix; if an unfixable transitive advisory appears, pin/override
  deliberately and record it in DECISIONS.md rather than dropping
  the step.

- Secret hygiene: keys are env-only (Vercel), never in chat or the
  repo. Client bundle was grepped after the D2 production build
  for secret env-var names (`GEMINI_API_KEY`, `RESEND_API_KEY`,
  `BETTER_AUTH_SECRET`, `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`,
  `CRON_SECRET`, VAPID private key) — see the D2 PR report for the
  result. Only `NEXT_PUBLIC_*` vars may reach the browser.
- GitHub secret scanning + push protection: repo setting,
  Ravindra to enable (Settings → Code security).

## Access review — Ravindra to confirm

Who can reach production data today. Confirm each line, fix any
that is not true, and re-check when people change:

- [ ] **Vercel** (project `college-companion`): only Ravindra's
      account; 2FA on. Env vars (DB URL, auth secret, Gemini,
      Resend, Blob token) visible only there.
- [ ] **Neon** (project `patient-dream-20346296`): only Ravindra;
      2FA on. No shared database users; app connects via the
      Vercel-integration credentials.
- [ ] **GitHub** (`ravindrakumavat/college-companion`): only
      Ravindra; 2FA on; branch protection on `main` (PR + CI
      required) — his setting to enable; secret scanning on.
- [ ] **Resend / Google AI Studio**: only Ravindra; API keys exist
      only in Vercel env, never pasted in chat/docs.
- [ ] **No shared accounts anywhere** — every human signs in as
      themselves; demo/seed accounts exist only in the demo
      college and must never be seeded into a real tenant.
- [ ] **Platform super-admin** (`platform@collegecompanion.app`):
      password + TOTP held by Ravindra only. Impersonation
      (support sessions) is time-capped, reason-required, bannered,
      audit-logged and visible to the college
      (`/admin/support-access`) — already enforced in code (S1).
- [ ] College admins are created by invite only; staff/admin 2FA
      is enforced server-side. Deactivated users lose sessions.

## Known gaps / follow-ups

- Malware scanning provider decision (Ravindra) — UNSCANNED
  labelling until then.
- HSTS preload after varsiq.in + verified domain email.
- Real-browser CSP console check on first live deploy.
- `npm audit` in CI (workflow paste) + GitHub secret scanning.
- Penetration test before the first paid contract (plan).
