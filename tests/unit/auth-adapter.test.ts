import { describe, expect, it } from 'vitest'

import {
  decodeVerifyEmailHint,
  detectNonUniqueUpdate,
  findIdsWithHint,
  hintedFindOneWhere,
  resolveNonUniqueUpdate,
  type FindIds,
  type NonUniqueUpdateTarget,
} from '@/lib/auth-adapter'

const byEmail = { model: 'user', where: [{ field: 'email', value: 'a@b.edu' }] }

describe('detectNonUniqueUpdate', () => {
  it('detects user update by email (modelKey wins)', () => {
    expect(detectNonUniqueUpdate(byEmail)).toEqual({
      model: 'user',
      field: 'email',
      value: 'a@b.edu',
      insensitive: true,
    })
    expect(
      detectNonUniqueUpdate({ model: 'users', modelKey: 'user', where: byEmail.where }),
    ).not.toBeNull()
  })

  it('detects verification update by identifier', () => {
    expect(
      detectNonUniqueUpdate({
        model: 'verification',
        where: [{ field: 'identifier', value: 'tok' }],
      }),
    ).toEqual({ model: 'verification', field: 'identifier', value: 'tok', insensitive: false })
  })

  it('passes through id updates, other models, and compound/non-eq wheres', () => {
    expect(
      detectNonUniqueUpdate({ model: 'user', where: [{ field: 'id', value: '1' }] }),
    ).toBeNull()
    expect(
      detectNonUniqueUpdate({ model: 'session', where: [{ field: 'token', value: 't' }] }),
    ).toBeNull()
    expect(
      detectNonUniqueUpdate({
        model: 'user',
        where: [
          { field: 'email', value: 'a@b.edu' },
          { field: 'id', value: '1' },
        ],
      }),
    ).toBeNull()
    expect(
      detectNonUniqueUpdate({
        model: 'user',
        where: [{ field: 'email', value: 'a@b.edu', operator: 'ne' }],
      }),
    ).toBeNull()
    expect(
      detectNonUniqueUpdate({
        model: 'user',
        where: [{ field: 'email', value: 'a@b.edu', connector: 'OR' }],
      }),
    ).toBeNull()
  })
})

describe('resolveNonUniqueUpdate', () => {
  const finder =
    (rows: { id: string }[]): FindIds =>
    async () =>
      rows

  it('rewrites to id when exactly one row matches', async () => {
    await expect(resolveNonUniqueUpdate(byEmail, finder([{ id: 'u1' }]))).resolves.toEqual({
      kind: 'rewrite',
      where: [{ field: 'id', value: 'u1' }],
    })
  })

  it('reports not-found when no row matches', async () => {
    await expect(resolveNonUniqueUpdate(byEmail, finder([]))).resolves.toEqual({
      kind: 'not-found',
    })
  })

  it('throws instead of guessing when the email exists at two colleges', async () => {
    await expect(
      resolveNonUniqueUpdate(byEmail, finder([{ id: 'u1' }, { id: 'u2' }])),
    ).rejects.toThrow(/multiple rows match/)
  })

  it('passes through without querying for non-intercepted updates', async () => {
    let queried = false
    const spy: FindIds = async () => {
      queried = true
      return []
    }
    await expect(
      resolveNonUniqueUpdate({ model: 'user', where: [{ field: 'id', value: '1' }] }, spy),
    ).resolves.toEqual({ kind: 'passthrough' })
    expect(queried).toBe(false)
  })
})

describe('verify-email hint', () => {
  const target: NonUniqueUpdateTarget = {
    model: 'user',
    field: 'email',
    value: 'a@b.edu',
    insensitive: true,
  }
  const hint = { userId: 'u2', email: 'a@b.edu' }
  const duplicates: FindIds = async () => [{ id: 'u1' }, { id: 'u2' }]
  const byId = async (id: string) =>
    id === 'u2' ? { id: 'u2', email: 'A@b.edu' } : { id, email: 'other@b.edu' }

  it('picks the hinted row among duplicate emails', async () => {
    await expect(findIdsWithHint(target, hint, byId, duplicates)).resolves.toEqual([{ id: 'u2' }])
    // And the full resolve then rewrites instead of throwing.
    await expect(
      resolveNonUniqueUpdate(byEmail, (t) => findIdsWithHint(t, hint, byId, duplicates)),
    ).resolves.toEqual({ kind: 'rewrite', where: [{ field: 'id', value: 'u2' }] })
  })

  it('falls back to refuse-to-guess on hint email mismatch', async () => {
    const wrongEmail = { userId: 'u2', email: 'someone-else@b.edu' }
    await expect(findIdsWithHint(target, wrongEmail, byId, duplicates)).resolves.toEqual([
      { id: 'u1' },
      { id: 'u2' },
    ])
  })

  it('falls back when the hinted row email does not match', async () => {
    const stale = { userId: 'u9', email: 'a@b.edu' }
    await expect(findIdsWithHint(target, stale, byId, duplicates)).resolves.toEqual([
      { id: 'u1' },
      { id: 'u2' },
    ])
  })

  it('no hint: duplicates still throw through resolve', async () => {
    await expect(
      resolveNonUniqueUpdate(byEmail, (t) => findIdsWithHint(t, undefined, byId, duplicates)),
    ).rejects.toThrow(/multiple rows match/)
  })

  it('narrows findOne by email to the hinted id only when email matches', () => {
    expect(hintedFindOneWhere(byEmail, hint)).toEqual([
      { field: 'email', value: 'a@b.edu' },
      { field: 'id', value: 'u2' },
    ])
    expect(hintedFindOneWhere(byEmail, { userId: 'u2', email: 'x@b.edu' })).toBeNull()
    expect(hintedFindOneWhere(byEmail, undefined)).toBeNull()
    expect(
      hintedFindOneWhere({ model: 'user', where: [{ field: 'id', value: 'u2' }] }, hint),
    ).toBeNull()
  })

  it('decodes token payload userId/email, rejects malformed', () => {
    const payload = Buffer.from(
      JSON.stringify({ email: 'a@b.edu', userId: 'u2', iat: 1, exp: 2 }),
    ).toString('base64url')
    expect(decodeVerifyEmailHint(`header.${payload}.sig`)).toEqual({
      userId: 'u2',
      email: 'a@b.edu',
    })
    expect(decodeVerifyEmailHint('not-a-jwt')).toBeNull()
    expect(decodeVerifyEmailHint('a.!!!.c')).toBeNull()
    expect(decodeVerifyEmailHint(undefined)).toBeNull()
    const noUser = Buffer.from(JSON.stringify({ email: 'a@b.edu' })).toString('base64url')
    expect(decodeVerifyEmailHint(`h.${noUser}.s`)).toBeNull()
  })
})
