import 'server-only'

import bcrypt from 'bcryptjs'

import { BCRYPT_COST, auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

import type { Role } from '@prisma/client'

// Invite helpers (Phase 1). Plain server module — NOT a 'use server'
// file, so these are ordinary functions, not callable action
// endpoints. They do NO session/role/college checks of their own:
// every caller (the invite Server Action, the CSV import) has already
// verified the caller is a COLLEGE_ADMIN of the target college.
// Previously these lived in src/lib/actions/auth.ts, where every
// exported function is a live, unauthenticated-callable endpoint —
// any signed-in student could have POSTed them to mint accounts.

export type InviteInput = {
  name: string
  email: string
  role: 'STUDENT' | 'FACULTY' | 'HOD' | 'COLLEGE_ADMIN'
}

export type InvitedUser = {
  id: string
  email: string
  role: Role
}

// Creates the user, role and credential account atomically. Random,
// unusable password until activation — the invitee sets their real
// password on /activate after verifying the emailed link.
//
// The optional `profile` is for CSV import (T4): the imported row's
// department, roll number and phone belong on the same user row, so
// they are written in the same transaction instead of a second update.
// The invite form passes nothing and is unchanged.
//
// Returns only id/email/role — never the user row (it carries the
// password hash).
export async function createInvitedUser(
  collegeId: string,
  input: InviteInput,
  profile?: { departmentId?: string; rollNumber?: string; phone?: string | null },
): Promise<InvitedUser> {
  const placeholderHash = await bcrypt.hash(crypto.randomUUID(), BCRYPT_COST)
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        collegeId,
        email: input.email,
        passwordHash: placeholderHash,
        name: input.name,
        emailVerified: false,
        mustSetPassword: true,
        isActive: true,
        ...(profile?.departmentId ? { departmentId: profile.departmentId } : {}),
        ...(profile?.rollNumber ? { rollNumber: profile.rollNumber } : {}),
        ...(profile?.phone ? { phone: profile.phone } : {}),
      },
    })
    await tx.userRole.create({
      data: { collegeId, userId: created.id, role: input.role },
    })
    await tx.account.create({
      data: {
        accountId: created.id,
        providerId: 'credential',
        userId: created.id,
        password: placeholderHash,
      },
    })
    return created
  })
  return { id: user.id, email: user.email, role: input.role }
}

// The verification email is the activation link: clicking it verifies
// the email, signs the user in, and lands them on /activate to set
// their password. Throws when email is not configured (no
// RESEND_API_KEY in production) — callers must catch it and say so,
// never let it escape as an unhandled throw.
export async function sendInviteEmail(email: string): Promise<void> {
  await auth.api.sendVerificationEmail({
    body: { email, callbackURL: '/activate' },
  })
}

// Re-send for an account that already exists and is still pending
// activation. Resets emailVerified first: an invitee who clicked an
// earlier link before autoSignInAfterVerification was enabled is
// verified but has no session and no usable password, and Better
// Auth silently no-ops sendVerificationEmail for verified users —
// so without the reset the re-send would send nothing and the
// account would stay stuck forever. Scoped by user id (not email,
// which can repeat across colleges) and to mustSetPassword accounts
// only, so an activated account can never be unverified this way.
// Callers have already authorised the re-send (college admin of the
// target's college); audit stays with the caller.
export async function resendInviteEmail(userId: string, email: string): Promise<void> {
  await prisma.user.updateMany({
    where: { id: userId, mustSetPassword: true },
    data: { emailVerified: false },
  })
  await sendInviteEmail(email)
}
