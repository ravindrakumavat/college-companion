import { NextResponse } from 'next/server'

import { loadSession } from '@/lib/auth-server'
import { StorageNotConfiguredError, getFileStorage } from '@/lib/files/storage'
import { prisma } from '@/lib/prisma'
import { getStudentScope } from '@/lib/student-data'

// GET /api/files/[id] — permission-checked download. The caller must
// own the file or be in its visibility scope (section / subject /
// college). The response is a redirect to a short-lived signed URL
// from the storage provider — the file itself never passes through
// the app server.
//
// The Vercel Blob store is not created yet, so this returns 503 with
// a clear message until T3 wires the storage backend in.

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const ctx = await loadSession()
  if (!ctx || !ctx.collegeId) {
    return NextResponse.json({ error: 'Sign in to download files.' }, { status: 401 })
  }

  const { id } = await params
  const file = await prisma.file.findFirst({
    where: { id, collegeId: ctx.collegeId, deletedAt: null },
    select: {
      id: true,
      storageKey: true,
      ownerId: true,
      visibility: true,
      subjectId: true,
      sectionId: true,
    },
  })
  if (!file) return NextResponse.json({ error: 'That file was not found.' }, { status: 404 })

  let allowed = false
  if (file.ownerId === ctx.user.id) {
    allowed = true
  } else if (file.visibility === 'COLLEGE') {
    allowed = true
  } else {
    const scope = await getStudentScope(ctx)
    if (scope) {
      if (
        file.visibility === 'SECTION' &&
        file.sectionId &&
        scope.sectionIds.includes(file.sectionId)
      )
        allowed = true
      if (
        file.visibility === 'SUBJECT' &&
        file.subjectId &&
        scope.subjectIds.includes(file.subjectId)
      ) {
        allowed = true
      }
    }
  }
  if (!allowed) {
    return NextResponse.json({ error: 'You do not have access to that file.' }, { status: 403 })
  }

  try {
    const url = await getFileStorage().downloadUrl(file.storageKey)
    return NextResponse.redirect(url)
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      return NextResponse.json(
        {
          error: 'File downloads are not available yet — the college has not set up file storage.',
        },
        { status: 503 },
      )
    }
    throw error
  }
}
