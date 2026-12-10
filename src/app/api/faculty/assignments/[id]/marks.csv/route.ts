import { NextResponse } from 'next/server'

import Papa from 'papaparse'

import { loadSession } from '@/lib/auth-server'
import { getFacultyScope } from '@/lib/faculty-data'
import { prisma } from '@/lib/prisma'

// GET /api/faculty/assignments/[id]/marks.csv — marks export for one
// assignment: one row per submission (student name, roll number,
// submitted at, late, marks, total marks, letter, feedback,
// released). Faculty export their own assignments; HoD export their
// department's; college admins export their college's. With no
// submissions the file is headers only, not an error. The caller is
// re-verified against the database here — the proxy never covers API
// routes, so this handler is the defence.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const ctx = await loadSession()
  if (!ctx || !ctx.collegeId) {
    return NextResponse.json({ error: 'Sign in to export marks.' }, { status: 401 })
  }
  const { id } = await params

  const assignment = await prisma.assignment.findFirst({
    where: { id, collegeId: ctx.collegeId, deletedAt: null },
    select: {
      id: true,
      title: true,
      subjectId: true,
      sectionId: true,
      termId: true,
      subject: { select: { code: true } },
    },
  })
  if (!assignment) {
    return NextResponse.json({ error: 'That assignment was not found.' }, { status: 404 })
  }

  const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
  if (!isAdmin) {
    if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
      return NextResponse.json(
        { error: 'Only faculty, heads of department and college admins can export marks.' },
        { status: 403 },
      )
    }
    const scope = await getFacultyScope(ctx)
    if (
      !scope ||
      scope.term.id !== assignment.termId ||
      !scope.assignments.some(
        (a) => a.subjectId === assignment.subjectId && a.sectionId === assignment.sectionId,
      )
    ) {
      return NextResponse.json({ error: 'That assignment is not one of yours.' }, { status: 403 })
    }
  }

  const submissions = await prisma.submission.findMany({
    where: { assignmentId: assignment.id, collegeId: ctx.collegeId, deletedAt: null },
    select: {
      submittedAt: true,
      isLate: true,
      student: { select: { name: true, rollNumber: true } },
      grade: {
        where: { deletedAt: null },
        select: {
          marks: true,
          totalMarks: true,
          gradeLetter: true,
          feedback: true,
          released: true,
        },
      },
    },
    orderBy: [{ student: { rollNumber: 'asc' } }, { student: { name: 'asc' } }],
  })

  const rows = submissions.map((s) => ({
    'Student name': s.student.name,
    'Roll number': s.student.rollNumber ?? '',
    'Submitted at': s.submittedAt.toISOString(),
    Late: s.isLate ? 'Yes' : 'No',
    Marks: s.grade?.marks === null || s.grade?.marks === undefined ? '' : Number(s.grade.marks),
    'Total marks':
      s.grade?.totalMarks === null || s.grade?.totalMarks === undefined
        ? ''
        : Number(s.grade.totalMarks),
    Letter: s.grade?.gradeLetter ?? '',
    Feedback: s.grade?.feedback ?? '',
    Released: s.grade?.released ? 'Yes' : 'No',
  }))
  const csv = Papa.unparse(rows, {
    columns: [
      'Student name',
      'Roll number',
      'Submitted at',
      'Late',
      'Marks',
      'Total marks',
      'Letter',
      'Feedback',
      'Released',
    ],
  })
  const fileName = `marks-${assignment.subject.code.toLowerCase()}-${assignment.id.slice(0, 8)}.csv`
  // A UTF-8 BOM keeps Excel from mangling non-ASCII names.
  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    },
  })
}
