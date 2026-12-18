import { describe, expect, it } from 'vitest'

import { detectNonUniqueUpdate, resolveNonUniqueUpdate, type FindIds } from '@/lib/auth-adapter'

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
