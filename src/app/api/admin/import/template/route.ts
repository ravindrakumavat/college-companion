import { NextResponse } from 'next/server'

import { loadSession } from '@/lib/auth-server'
import { IMPORT_TYPES, buildTemplateCsv } from '@/lib/imports/csv'

import type { ImportType } from '@prisma/client'

// GET /api/admin/import/template?type=STUDENTS — downloadable CSV
// template (header row + one example row) for the import type.
// College admins only; the file is generated, never read from disk.
export async function GET(request: Request): Promise<NextResponse> {
  const ctx = await loadSession()
  if (!ctx || !ctx.roles.includes('COLLEGE_ADMIN') || !ctx.collegeId) {
    return NextResponse.json(
      { error: 'Only a college admin can download import templates.' },
      { status: 403 },
    )
  }
  const type = new URL(request.url).searchParams.get('type')
  if (!type || !IMPORT_TYPES.some((t) => t.value === type)) {
    return NextResponse.json({ error: 'Pick an import type first.' }, { status: 400 })
  }
  const csv = buildTemplateCsv(type as ImportType)
  const fileName = `${type.toLowerCase()}-template.csv`
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    },
  })
}
