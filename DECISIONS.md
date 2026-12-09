# Decisions — College Companion

Locked technical decisions. Change these only with a new dated entry below
explaining why; never silently rewrite an entry.

## ORM — Prisma 7.10.1 (locked in Phase 0, 2026-12-09)

- `prisma` and `@prisma/client` pinned to exactly `7.10.1` (no `^` range).
- Chosen because: the full 29-model schema, migrations and seed were built on
  Prisma in Phase 0; it fits the relational data (students, enrolments,
  attendance) and managed Postgres; the team already runs it on staging.
- Drizzle was offered in Phase 0 and NOT chosen. Do not switch ORMs and do
  not rewrite the Phase 0 schema or seed.

## Auth — Better Auth 1.7.30 (locked in Phase 1, 2026-12-09)

- `better-auth` pinned to exactly `1.7.30` (stable only; do NOT use
  `1.8.0-beta`).
- Users, sessions and accounts live in our own Postgres (Neon), via the
  Better Auth Prisma adapter. No hosted auth service.
- Chosen because: open-source framework (free, self-hosted, no vendor
  lock-in); Prisma adapter fits the existing stack; email+password,
  email verification, password reset and TOTP two-factor are built in;
  database sessions work with the existing Postgres.

## Rejected

- **Auth.js (NextAuth) — rejected 2026-12-09.** Reported as
  security-patch-only since September 2025. Do not install `next-auth`.
- **Supabase Auth, Clerk, or any hosted auth service — rejected.** Auth data
  stays in our own Postgres.
- **Better Auth Infrastructure — rejected.** That is the paid ($20/month)
  dashboard product. We use the free open-source framework only; do not sign
  up for it.

## Database — Neon Postgres + @prisma/adapter-pg 7.10.1 (locked in Phase 0)

- Managed Postgres via Neon (free tier, US East), wired into Vercel.
- Prisma connects through the `PrismaPg` driver adapter
  (`@prisma/adapter-pg`, exactly `7.10.1`).

## File storage — Vercel Blob (locked in Phase 1, 2026-12-09)

- Native on Vercel, per-college prefixes, short-lived signed URLs for
  downloads. Free tier.

## File storage — T3 implementation (2026-12-09)

- Store `college-companion-files`, PRIVATE access, 1 GB free tier,
  region IAD1 (Washington, D.C.). `BLOB_READ_WRITE_TOKEN` is set on
  Vercel for Production + Preview (with `BLOB_STORE_ID`).
- `@vercel/blob` pinned to exactly `2.9.0` (stable). Uploads use
  `put(key, file, { access: 'private', contentType })` with the
  per-college key from `buildStorageKey`
  (`college-<id>/<notes|submissions>/<uuid>/<safe-name>`).
- Downloads use the SDK's signed-URL mechanism, not a proxy and not
  a public URL: `issueSignedToken` scopes a token to the one
  pathname for `get` only, then `presignUrl` mints a URL that
  expires after 5 minutes. The SDK's `getDownloadUrl` only appends
  `?download=1` and signs nothing, so it is not used. The file
  never passes through the app server.
- Per-college quota: 500 MB default in `College.settings`
  (`storageQuotaBytes`), enforced at upload time by summing live
  `File.sizeBytes` per college (excluding seeded placeholder files,
  which occupy no Blob bytes). A guard against one college filling
  the shared 1 GB store, not billing — no overage or purchase flow.
  Two colleges at the 500 MB default already fill the store, so
  there is no headroom beyond the first college at the default.
  Admin visibility of quota usage (an admin seeing how much of the
  quota a college has used) is deferred to Phase 2: there is no
  admin surface in Phase 1, so nothing admin-visible exists yet.
- Virus scanning: `File.scanStatus` (`UNSCANNED` / `PENDING` /
  `CLEAN` / `INFECTED`, default `UNSCANNED`) plus nullable
  `scannedAt`, behind a `FileScanner` adapter interface
  (`src/lib/files/scan.ts`). No provider is configured, so the
  no-provider implementation returns no verdict and every file
  stays `UNSCANNED`. Downloads are NOT blocked on scan status in
  Phase 1; unscanned files are honestly labelled ("Not scanned for
  viruses yet") in the notes list where the download is offered.
- Resubmitted / deleted files no longer orphan blobs: the
  superseded File row is soft-deleted and its blob removed
  (best-effort) on resubmit; note delete removes the blob the same
  way. A blob that is already gone never fails the action.

## Email — Resend (locked in Phase 1, 2026-12-09)

- Transactional email provider for verification, password reset and invites.
  Free tier. `RESEND_API_KEY` required before staging verification of email
  flows.

## Known risks (accepted, 2026-12-09)

- **Session tokens are stored unhashed in Postgres.** Better Auth's Prisma
  adapter stores its session token as a high-entropy random value and looks
  it up on every request; hashing it would break the library. This deviates
  from the Phase 0 rule "raw tokens are never stored", and the deviation is
  recorded here rather than buried in a code comment.
  Mitigations: database sessions (not JWTs); 7-day expiry with refresh
  after 1 day of activity; password change revokes other sessions; an
  explicit "sign out everywhere" control revokes all sessions; session rows
  live only in our own Neon Postgres behind its access controls; session
  cookies are httpOnly. Accepted because the library requires it — there is
  no supported hashed-token mode.
