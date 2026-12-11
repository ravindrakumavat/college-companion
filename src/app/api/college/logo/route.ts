import { NextResponse } from 'next/server'

import { loadSession } from '@/lib/auth-server'
import { BlobNotFoundError, StorageNotConfiguredError, getFileStorage } from '@/lib/files/storage'
import { prisma } from '@/lib/prisma'

// GET /api/college/logo — the college logo for the shell sidebar
// (A5). The logo is a College.logoUrl pathname, not a File row, so
// there is no /api/files/[id] to serve it. Any signed-in user of the
// college may load it — it is the college's own branding, shown to
// everyone in the sidebar. Like file downloads, the response is a
// redirect to a short-lived signed URL (5 minutes, get-only, this
// one pathname — see VercelBlobStorage.downloadUrl); the store is
// private, so there is no public permanent URL for the logo.
export async function GET(): Promise<NextResponse> {
  const ctx = await loadSession()
  if (!ctx || !ctx.collegeId) {
    return NextResponse.json({ error: 'Sign in to view the college logo.' }, { status: 401 })
  }

  const college = await prisma.college.findUnique({
    where: { id: ctx.collegeId },
    select: { logoUrl: true },
  })
  if (!college?.logoUrl) {
    return NextResponse.json(
      { error: 'No logo has been uploaded for this college.' },
      { status: 404 },
    )
  }

  try {
    const url = await getFileStorage().downloadUrl(college.logoUrl)
    return NextResponse.redirect(url)
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      return NextResponse.json({ error: 'File storage is not set up yet.' }, { status: 503 })
    }
    if (error instanceof BlobNotFoundError) {
      return NextResponse.json({ error: 'That logo is no longer in storage.' }, { status: 404 })
    }
    return NextResponse.json({ error: 'Could not load the logo — try again.' }, { status: 503 })
  }
}
