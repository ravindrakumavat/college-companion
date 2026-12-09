// Prisma 7 config (Phase 0).
//
// The datasource URL is NOT in schema.prisma any more (Prisma 7 removed `url`
// from the datasource block). It lives here for Migrate, and in the driver
// adapter passed to PrismaClient for runtime use (see prisma/seed.ts).
// Never commit a real DATABASE_URL — copy .env.example to .env.local.
import { defineConfig, env } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
})
