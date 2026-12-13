import 'server-only'

import { prisma } from './prisma'
import type { FeatureRequestItem } from './feature-requests'

// Feature-request reads (Phase 6, F2). Platform list sees every
// tenant's requests (that is the point of the log); the admin list
// is strictly tenant-scoped.

export async function listFeatureRequests(): Promise<FeatureRequestItem[]> {
  const rows = await prisma.featureRequest.findMany({
    orderBy: { createdAt: 'desc' },
    take: 500,
    include: { college: { select: { name: true } } },
  })
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    collegeId: r.collegeId,
    collegeName: r.college?.name ?? null,
    requestedBy: r.requestedBy,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  }))
}

export async function listCollegeFeatureRequests(collegeId: string): Promise<FeatureRequestItem[]> {
  const rows = await prisma.featureRequest.findMany({
    where: { collegeId },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { college: { select: { name: true } } },
  })
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    collegeId: r.collegeId,
    collegeName: r.college?.name ?? null,
    requestedBy: r.requestedBy,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  }))
}
