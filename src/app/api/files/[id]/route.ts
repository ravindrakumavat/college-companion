import { NextResponse } from 'next/server'

import { loadSession } from '@/lib/auth-server'
import {
  BlobNotFoundError,
  PLACEHOLDER_STORAGE_KEY_PREFIX,
  StorageNotConfiguredError,
  getFileStorage,
} from '@/lib/files/storage'
import { prisma } from '@/lib/prisma'
import { getStudentScope } from '@/lib/student-data'

// GET /api/files/[id] — permission-checked download. The caller must
// own the file or be in its visibility scope (section / subject /
// college). The response is a redirect to a short-lived signed URL
// from the storage provider (5 minutes, scoped to this one file —
// see VercelBlobStorage.downloadUrl) — the file itself never passes
// through the app server, and the store is private, so there is no
// public permanent URL for any file.
//
// When the Blob store is not configured this returns 503 with a
// clear message. A file whose blob is gone (or was never uploaded —
// seeded demo files carry placeholder keys) returns 404, and any
// other storage failure returns 503 with a "try again" message
// instead of a bare 500. Scan status is labelled in the UI where the
// download is offered (notes list); downloads are not blocked on
// scan status in Phase 1 (no scanning provider exists yet).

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
      // SECTION files need the exact (subject, section) pair the
      // student is enrolled in — section alone would let a student
      // in section B of any subject download a section-B file from
      // a subject they do not take. SECTION files always carry both
      // ids (note uploads and assignment attachments set them), so
      // a missing id fails closed.
      if (
        file.visibility === 'SECTION' &&
        file.subjectId &&
        file.sectionId &&
        scope.enrolmentPairs.some(
          (p) => p.subjectId === file.subjectId && p.sectionId === file.sectionId,
        )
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

  // Seeded demo files carry placeholder storage keys that were
  // never uploaded to Blob (see PLACEHOLDER_STORAGE_KEY_PREFIX).
  // Answer 404 directly: minting a signed URL for a nonexistent
  // pathname would only fail later, at the download, with a
  // generic error.
  if (file.storageKey.startsWith(PLACEHOLDER_STORAGE_KEY_PREFIX)) {
    return NextResponse.json({ error: 'That file is no longer in storage.' }, { status: 404 })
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
    if (error instanceof BlobNotFoundError) {
      return NextResponse.json({ error: 'That file is no longer in storage.' }, { status: 404 })
    }
    return NextResponse.json({ error: 'File download failed — try again.' }, { status: 503 })
  }
}
