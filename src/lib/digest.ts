import 'server-only'

import { prisma } from './prisma'
import { bestEffort } from './action-result'
import { countAttendance, pct, type AttendanceStatusValue } from './attendance'
import { isNotificationEventEnabled } from './notifications'
import { dispatchEmailNotifications, dispatchPushNotifications } from './notification-delivery'
import { notificationEmailLayout, sendEmail } from './email'
import { SITE_URL } from './site'
import { parseCollegeSettings } from './college-settings'
import { productNameOf } from './branding'
import { formatWallClockDate } from './utils'

// Daily digest + reminders cron (Phase 3, C2). Run once a day by
// Vercel Cron (08:00 IST) via /api/cron/digest, CRON_SECRET-guarded.
// Three jobs, in order:
//   1. Deadline reminders — published assignments due within 24h,
//      enrolled students who have not submitted. Deduped forever per
//      (user, assignment) via the delivery log: a rerun never spams.
//   2. Attendance at-risk alerts — subject % strictly below the
//      college threshold in the active term. Deduped per
//      (user, subject, Asia/Kolkata day) via the delivery log.
//   3. Digest flush — QUEUED delivery rows (quiet hours, digest
//      opt-in, college digest mode) grouped per user into ONE email;
//      rows flip to SENT/LOGGED/FAILED. Reminders/alerts created in
//      steps 1–2 join the same digest when the user is in digest
//      mode. The digest sends regardless of quiet hours — it is the
//      release mechanism, otherwise the queue would never drain.
// Idempotent-ish: safe to run twice; dedupe + QUEUED-only flush mean
// the second run sends nothing new. Suspended colleges are skipped.

export type DigestRunSummary = {
  deadlineReminders: number
  attendanceAlerts: number
  digestEmails: number
  digestItems: number
}

/** Start of the current Asia/Kolkata calendar day, as a UTC instant. */
function kolkataDayStart(now: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(now)
  // IST is UTC+05:30 year-round (no DST).
  return new Date(`${parts}T00:00:00+05:30`)
}

async function deadlineReminders(now: Date): Promise<number> {
  const assignments = await prisma.assignment.findMany({
    where: {
      status: 'PUBLISHED',
      deletedAt: null,
      dueDate: { gt: now, lte: new Date(now.getTime() + 24 * 3600000) },
      college: { status: { not: 'SUSPENDED' } },
    },
    select: {
      id: true,
      collegeId: true,
      subjectId: true,
      sectionId: true,
      termId: true,
      title: true,
      dueDate: true,
      subject: { select: { code: true, name: true } },
    },
  })
  let sent = 0
  for (const assignment of assignments) {
    if (!(await isNotificationEventEnabled(assignment.collegeId, 'assignmentPosted'))) continue
    // Exact (subject, section) pair; section-less assignments are
    // subject-wide (same rule as the student assignment list).
    const enrolments = await prisma.enrolment.findMany({
      where: {
        collegeId: assignment.collegeId,
        termId: assignment.termId,
        subjectId: assignment.subjectId,
        status: 'ACTIVE',
        ...(assignment.sectionId ? { sectionId: assignment.sectionId } : {}),
      },
      select: { studentId: true },
    })
    if (enrolments.length === 0) continue
    const studentIds = [...new Set(enrolments.map((e) => e.studentId))]
    const [submitted, alreadyReminded] = await Promise.all([
      prisma.submission.findMany({
        where: { assignmentId: assignment.id, studentId: { in: studentIds }, deletedAt: null },
        select: { studentId: true },
      }),
      prisma.notificationDelivery.findMany({
        where: {
          channel: 'EMAIL',
          event: 'deadlineReminder',
          relatedId: assignment.id,
          userId: { in: studentIds },
        },
        select: { userId: true },
      }),
    ])
    const skip = new Set([
      ...submitted.map((s) => s.studentId),
      ...alreadyReminded.map((d) => d.userId),
    ])
    const recipients = studentIds.filter((id) => !skip.has(id))
    if (recipients.length === 0) continue
    const title = `Due soon: ${assignment.title}`
    const body = `${assignment.subject.code} ${assignment.subject.name} — due ${formatWallClockDate(assignment.dueDate.toISOString())}. You have not submitted yet.`
    const rows = await prisma.notification.createManyAndReturn({
      data: recipients.map((userId) => ({
        collegeId: assignment.collegeId,
        userId,
        title,
        body,
        type: 'ASSIGNMENT' as const,
        relatedId: assignment.id,
      })),
      select: { id: true, userId: true },
    })
    const reminderInput = {
      collegeId: assignment.collegeId,
      recipients: rows.map((r) => ({ userId: r.userId, notificationId: r.id })),
      title,
      body,
      event: 'deadlineReminder',
      prefEvent: 'assignmentPosted' as const,
      relatedId: assignment.id,
    }
    await Promise.all([
      bestEffort('deadline reminder email', () => dispatchEmailNotifications(reminderInput)),
      bestEffort('deadline reminder push', () => dispatchPushNotifications(reminderInput)),
    ])
    sent += recipients.length
  }
  return sent
}

async function attendanceAlerts(now: Date): Promise<number> {
  const dayStart = kolkataDayStart(now)
  const colleges = await prisma.college.findMany({
    where: { status: { not: 'SUSPENDED' } },
    select: { id: true, attendanceThreshold: true },
  })
  let sent = 0
  for (const college of colleges) {
    if (!(await isNotificationEventEnabled(college.id, 'attendanceAtRisk'))) continue
    const term = await prisma.term.findFirst({
      where: { collegeId: college.id, isActive: true },
      select: { id: true },
    })
    if (!term) continue
    const enrolments = await prisma.enrolment.findMany({
      where: { collegeId: college.id, termId: term.id, status: 'ACTIVE' },
      select: {
        studentId: true,
        subjectId: true,
        subject: { select: { code: true, name: true } },
      },
    })
    if (enrolments.length === 0) continue
    const records = await prisma.attendanceRecord.findMany({
      where: {
        collegeId: college.id,
        deletedAt: null,
        studentId: { in: [...new Set(enrolments.map((e) => e.studentId))] },
        session: { termId: term.id, deletedAt: null },
      },
      select: { studentId: true, status: true, session: { select: { subjectId: true } } },
    })
    const byPair = new Map<string, AttendanceStatusValue[]>()
    for (const r of records) {
      const key = `${r.studentId}:${r.session.subjectId}`
      const list = byPair.get(key) ?? []
      list.push(r.status as AttendanceStatusValue)
      byPair.set(key, list)
    }
    for (const enrolment of enrolments) {
      const counts = countAttendance(
        byPair.get(`${enrolment.studentId}:${enrolment.subjectId}`) ?? [],
      )
      if (counts.total === 0) continue
      const percent = pct(counts.attended, counts.total)
      if (percent >= college.attendanceThreshold) continue
      const already = await prisma.notificationDelivery.findFirst({
        where: {
          channel: 'EMAIL',
          event: 'attendanceAtRisk',
          relatedId: enrolment.subjectId,
          userId: enrolment.studentId,
          createdAt: { gte: dayStart },
        },
        select: { id: true },
      })
      if (already) continue
      const title = `Attendance at risk: ${enrolment.subject.code}`
      const body = `Your ${enrolment.subject.name} attendance is ${percent}% (${counts.attended}/${counts.total}), below the ${college.attendanceThreshold}% threshold.`
      const row = await prisma.notification.create({
        data: {
          collegeId: college.id,
          userId: enrolment.studentId,
          title,
          body,
          type: 'ATTENDANCE',
          relatedId: enrolment.subjectId,
        },
        select: { id: true, userId: true },
      })
      const alertInput = {
        collegeId: college.id,
        recipients: [{ userId: row.userId, notificationId: row.id }],
        title,
        body,
        event: 'attendanceAtRisk',
        prefEvent: 'attendanceAtRisk' as const,
        relatedId: enrolment.subjectId,
      }
      await Promise.all([
        bestEffort('attendance alert email', () => dispatchEmailNotifications(alertInput)),
        bestEffort('attendance alert push', () => dispatchPushNotifications(alertInput)),
      ])
      sent += 1
    }
  }
  return sent
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

async function flushDigest(): Promise<{ emails: number; items: number }> {
  const queued = await prisma.notificationDelivery.findMany({
    where: { channel: 'EMAIL', status: 'QUEUED' },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      userId: true,
      title: true,
      body: true,
      user: {
        select: {
          email: true,
          isActive: true,
          college: { select: { status: true, settings: true } },
        },
      },
    },
  })
  const byUser = new Map<string, typeof queued>()
  for (const row of queued) {
    const list = byUser.get(row.userId) ?? []
    list.push(row)
    byUser.set(row.userId, list)
  }
  let emails = 0
  let items = 0
  for (const rows of byUser.values()) {
    const user = rows[0].user
    if (!user.isActive || user.college?.status === 'SUSPENDED') {
      await prisma.notificationDelivery.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: {
          status: 'SUPPRESSED',
          reason: 'Account inactive or college suspended at digest time.',
        },
      })
      continue
    }
    const branding = parseCollegeSettings(user.college?.settings).branding
    const product = productNameOf(branding)
    const link = `${SITE_URL}/notifications`
    const subject =
      rows.length === 1 ? rows[0].title : `Your ${product} digest (${rows.length} updates)`
    const htmlItems = rows
      .map(
        (r) =>
          `<p><strong>${escapeHtml(r.title)}</strong>${r.body ? `<br>${escapeHtml(r.body)}` : ''}</p>`,
      )
      .join('')
    const textItems = rows.map((r) => `- ${r.title}${r.body ? `\n  ${r.body}` : ''}`).join('\n')
    const result = await sendEmail({
      to: user.email,
      subject,
      html: notificationEmailLayout(
        'Your daily digest',
        `${htmlItems}<p><a href="${link}">Open College Companion</a></p>`,
      ),
      text: `Your daily digest\n\n${textItems}\n\nOpen College Companion: ${link}`,
    })
    await prisma.notificationDelivery.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: {
        status:
          result.status === 'sent' ? 'SENT' : result.status === 'logged' ? 'LOGGED' : 'FAILED',
        reason: result.status === 'sent' ? 'Sent in daily digest.' : result.reason,
        providerId: result.status === 'sent' ? result.providerId : null,
        sentAt: result.status === 'sent' ? new Date() : null,
      },
    })
    emails += 1
    items += rows.length
  }
  return { emails, items }
}

export async function runDigestCron(now = new Date()): Promise<DigestRunSummary> {
  const reminders = await deadlineReminders(now)
  const alerts = await attendanceAlerts(now)
  const digest = await flushDigest()
  return {
    deadlineReminders: reminders,
    attendanceAlerts: alerts,
    digestEmails: digest.emails,
    digestItems: digest.items,
  }
}
