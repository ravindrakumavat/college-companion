import 'server-only'

import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

// Shared PrismaClient for server code (Phase 1 data-access layer).
// Prisma 7 requires a driver adapter — plain `new PrismaClient()` throws.
//
// DATABASE_URL falls back to the same localhost placeholder as
// prisma.config.ts so `next build` works on a machine without env vars
// (notably Vercel builds). Any real query against the placeholder fails
// loudly with connection refused; the seed throws explicitly when the
// variable is unset. Never commit a real DATABASE_URL.
const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/college_companion'

const adapter = new PrismaPg({ connectionString })

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient
}

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
