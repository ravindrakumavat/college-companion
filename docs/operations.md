# Operations runbook (Phase 4, D4)

Reliability plug-ins: health checks, error tracking, backups,
restore drill, status page, rollback, env checklist. Everything
here is $0 (free tiers) and plug-in style: code is live, external
accounts/keys are Ravindra's steps when ready.

## Health + uptime

- `GET /api/health` — public, no auth, no secrets/tenant data.
  `200 {ok:true, db:"up", commit, timestamp}` when the app and
  Postgres answer; `503` when the DB ping fails or times out (3s).
- `/status` — public page rendering the same live check. No fake
  uptime history; historical uptime comes from the monitor below.
- Alerting options (pick one, both free):
  1. **GitHub Actions cron** (no new account): paste the workflow
     in "Workflows to paste" below — checks every 15 min, fails
     the run (GitHub emails the repo owner) on non-200.
  2. **UptimeRobot free tier**: HTTP monitor on
     `https://college-companion-nine.vercel.app/api/health`,
     keyword `"ok":true`, alert to Ravindra's email. Gives the
     history graph a college IT head may ask for.
- Note: Neon free tier suspends compute when idle; the first ping
  after idle can be slow but should still answer inside 3s. If
  false 503s appear at night, raise the monitor's confirmation
  count before paging.

## Error tracking (Sentry plug-in)

Code: `src/lib/monitoring.ts` — plain-fetch Sentry envelope, no
SDK. Capture points: unhandled server errors
(`src/instrumentation.ts` `onRequestError`), `bestEffort`
post-commit failures, digest + retention cron failures.
`console.error` stays everywhere; Vercel Runtime Logs are still
the first resort.

**To switch on (Ravindra, ~5 min):**

1. sentry.io → create free account/project, platform **Next.js**.
2. Copy the DSN (Settings → Client Keys).
3. Vercel → college-companion → Settings → Environment Variables
   → add `SENTRY_DSN` = the DSN (Production + Preview). Paste it
   there only — never in chat.
4. Redeploy. Trigger a test error (e.g. temporarily visit a
   broken route in Preview) and confirm the event arrives with
   label/environment/release tags.

**What is sent:** error type/message/stack, a caller label
(e.g. `digest cron`), environment, commit SHA. **What is never
sent:** user ids, emails, request bodies, tenant data, provider
response bodies, keys. Client-side render errors are not captured
yet (error.tsx shows the digest; the server copy is captured) —
adding browser capture needs a public DSN + CSP `connect-src`
allowance for Sentry ingest; do it deliberately, not by default.

## Backups

Neon free tier keeps limited point-in-time history. Belt and
braces: scheduled `pg_dump` artifacts on GitHub (free).

- Manual: `DATABASE_URL=... scripts/backup-db.sh` → timestamped
  custom-format dump in `./backups/` (gitignored). Prints path +
  size only, never credentials.
- Scheduled: paste the backup workflow below. Weekly dump as a
  GitHub Actions artifact, 30-day retention, using the existing
  `DATABASE_URL` repo secret (same secret the staging workflow
  uses). Artifact contains real data — repo access = data access;
  keep the repo private and treat artifacts as production data.
- Retention policy alignment (D3): backups expire with the
  artifact retention (30 days); do not copy dumps elsewhere
  without updating docs/legal/ retention statements.

## Restore drill (exit criterion 2 — needs Ravindra's Neon access)

A backup never restored is a hope, not a backup. Drill quarterly
and after any schema-heavy phase. **Never drill against prod.**

1. Neon console → project → Branches → create branch
   `restore-drill-YYYYMMDD` (copy-on-write, free) **or** create a
   throwaway database in the same project.
2. Download the latest backup artifact from GitHub Actions (or run
   `scripts/backup-db.sh` against prod `DATABASE_URL`).
3. Restore into the scratch target:
   `RESTORE_DATABASE_URL=<scratch-branch-url> scripts/restore-db.sh <dump>`
   The script refuses prod-looking hosts and requires typing the
   target host to confirm.
4. Verify against the scratch DB:
   - Row counts sane: `SELECT count(*) FROM "User";` etc. for
     College/User/AttendanceRecord/Grade/Complaint.
   - Latest migration present: `SELECT * FROM "_prisma_migrations"
ORDER BY finished_at DESC LIMIT 1;`
   - Point a local/preview build at the scratch DB
     (`DATABASE_URL=<scratch> npm run dev`), sign in as a demo
     user, open dashboard + attendance + complaints.
5. Record the drill below (date, dump age, duration, result).
6. Delete the scratch branch.

| Date                  | Dump from | Restored into | Verified | By  |
| --------------------- | --------- | ------------- | -------- | --- |
| _pending first drill_ |           |               |          |     |

**Real production restore** (data loss/corruption): stop writes
(Vercel → pause/maintenance or revoke DB credentials), take a
fresh dump of the damaged DB first if reachable, restore with
`scripts/restore-db.sh --force-prod`, verify as above, then
follow the breach/incident process if data was exposed
(docs/legal/). Communicate using the incident template below.

## Rollback

- **App:** Vercel → Deployments → previous Ready production
  deployment → ⋯ → **Promote to Production** (instant, no rebuild).
  Then fix forward on a branch; do not leave prod on an old build
  silently — note it in the incident log.
- **Database:** migrations are forward-only. A bad migration is
  fixed by a new migration, or by restore (above) if data is
  damaged. Never hand-edit `_prisma_migrations`.
- **Env vars:** Vercel keeps no history — record changes in the
  incident log when made during an incident.

## Incident template (colleges + status)

```
Subject: College Companion — [investigating|identified|resolved]: <one line>

What happened: <plain language, no jargon>
Who is affected: <all colleges / one college / one feature>
Since when: <IST time>
What we are doing: <current action>
Data impact: <none known / describe honestly>
Next update: <time, max 2 hours during an incident>
```

Post the same text to affected college admins by email + in-app
announcement once the app allows; keep /status honest (it is a
live check, so it corrects itself when service returns).

## Release checklist (semester rhythm, Phase 6 F2)

Colleges run on an academic calendar; our releases respect it.
**Never ship a breaking change in a college's exam week** — if a
pilot/paid college is in exams, only S1 fixes ship, everything
else waits.

Before merging to `main` (every change):

- [ ] CI green: unit tests, integration (tenant isolation),
      lint, typecheck, format check, production build.
- [ ] Schema change? Migration is forward-only, hand-checked
      SQL, and the staging run is planned for right after merge.
- [ ] Tenant isolation: every new query/action checks role +
      `collegeId`; exact (subject, section) pairs, never
      cross-product filtering.
- [ ] Public claims still true: pricing/security/privacy/help
      copy matches what ships (no invented numbers, ever).
- [ ] Exam-week check: no pilot/paid college in exams for
      breaking or UI-reshaping changes.
- [ ] Rollback known: previous Vercel deployment can be
      promoted instantly (see Rollback); DB changes have a
      forward-fix plan.

After merging:

- [ ] Staging DB run if a migration landed; verify it succeeded.
- [ ] Production deploy finished; `/api/health` ok, `/status`
      honest, one signed-in smoke check of the changed flow.
- [ ] Note the release in the pilot log of any affected college.

## Env / config checklist

Staging mirrors production: same variable names everywhere; only
values differ. "Plug-in" = feature off cleanly until set.

| Variable                                                          | Where                              | Required?   | Notes                                                                 |
| ----------------------------------------------------------------- | ---------------------------------- | ----------- | --------------------------------------------------------------------- |
| `DATABASE_URL`                                                    | Vercel Prod+Preview; GitHub secret | Yes         | Neon Postgres. GitHub secret also feeds staging + backup workflows.   |
| `BETTER_AUTH_SECRET`                                              | Vercel Prod+Preview                | Yes         | Session signing. Rotating logs everyone out.                          |
| `BETTER_AUTH_URL`                                                 | Vercel Prod                        | Prod        | Derives from `APP_URL` when unset.                                    |
| `APP_URL` / `NEXT_PUBLIC_APP_URL`                                 | Vercel Prod+Preview                | Recommended | Canonical URL; Vercel fallback until varsiq.in. Set both, same value. |
| `BLOB_READ_WRITE_TOKEN`                                           | Vercel (integration)               | For files   | Private Blob store.                                                   |
| `RESEND_API_KEY`                                                  | Vercel Prod+Preview                | Plug-in     | Unset = emails LOGGED not sent.                                       |
| `EMAIL_FROM`                                                      | Vercel                             | With Resend | `onboarding@resend.dev` until domain verified (403 to non-owners).    |
| `GEMINI_API_KEY`                                                  | Vercel Prod+Preview                | Plug-in     | Unset = companion disabled. Free tier only, never billing.            |
| `GEMINI_MODEL`                                                    | Vercel                             | Optional    | Defaults to `gemini-flash-lite-latest`.                               |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`        | Vercel                             | Plug-in     | Unset = push UI hidden.                                               |
| `CRON_SECRET`                                                     | Vercel                             | For crons   | Digest + retention fail closed (503) without it.                      |
| `GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET/TENANT_ID` | Vercel                             | Plug-in     | SSO buttons only when a pair is set; fail-closed sign-in.             |
| `SUPPORT_EMAIL`                                                   | Vercel                             | Recommended | Grievance contact on /privacy + /terms.                               |
| `SENTRY_DSN`                                                      | Vercel Prod+Preview                | Plug-in     | Unset = error capture no-op (this doc).                               |
| `SEED_DEMO_PASSWORD`                                              | GitHub secret; local               | Seed only   | Never set in Vercel prod.                                             |
| `TEST_DATABASE_URL`                                               | CI only                            | Tests       | Throwaway Postgres service container.                                 |

Vercel-provided (do not set): `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`
(health/status/monitoring read these), Neon integration vars.

## Workflows to paste (Ravindra — workflow files can't be pushed by tool)

Create `.github/workflows/backup.yml`:

```yaml
name: Weekly database backup

on:
  schedule:
    - cron: '30 20 * * 0' # Sunday 20:30 UTC = Monday 02:00 IST
  workflow_dispatch:

jobs:
  backup:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Install PostgreSQL client
        run: sudo apt-get update && sudo apt-get install -y postgresql-client
      - name: Dump database
        env:
          DATABASE_URL: ${{ secrets.DATABASE_URL }}
        run: scripts/backup-db.sh ./backups
      - name: Upload dump artifact
        uses: actions/upload-artifact@v4
        with:
          name: db-backup-${{ github.run_id }}
          path: backups/*.dump
          retention-days: 30
```

Create `.github/workflows/uptime.yml` (skip if using UptimeRobot):

```yaml
name: Uptime check

on:
  schedule:
    - cron: '*/15 * * * *'
  workflow_dispatch:

jobs:
  health:
    runs-on: ubuntu-latest
    steps:
      - name: Check /api/health
        run: |
          for i in 1 2 3; do
            code=$(curl -s -o /tmp/health.json -w '%{http_code}' \
              https://college-companion-nine.vercel.app/api/health || echo 000)
            echo "attempt $i: HTTP $code $(cat /tmp/health.json 2>/dev/null)"
            [ "$code" = "200" ] && exit 0
            sleep 20
          done
          echo "Health check failed after 3 attempts" >&2
          exit 1
```

Note: GitHub disables scheduled workflows in forks and after 60
days of repo inactivity — the backup run failing silently is the
risk; check the Actions tab monthly, or use UptimeRobot for the
alerting path.
