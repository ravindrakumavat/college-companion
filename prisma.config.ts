// Prisma 7 config (Phase 0).
//
// The datasource URL is NOT in schema.prisma any more (Prisma 7 removed `url`
// from the datasource block). It lives here for Migrate, and in the driver
// adapter passed to PrismaClient for runtime use (see prisma/seed.ts).
// Never commit a real DATABASE_URL — copy .env.example to .env.local.
//
// NOTE (2026-12-09): the URL defaults to a localhost placeholder instead of
// throwing when DATABASE_URL is unset. `prisma generate` (and validate /
// migrate diff) only need *some* value — they never connect — but this config
// file is loaded for every Prisma command, so a throw here broke `generate`
// on any machine without the variable set (notably Vercel builds, which have
// no env vars yet: the missing generated client made `next build` fail type
// checking prisma/seed.ts). Real commands stay safe: `migrate deploy`
// against the placeholder fails loudly with connection refused, and
// prisma/seed.ts throws explicitly when DATABASE_URL is unset.
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url:
      process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/college_companion',
  },
})
