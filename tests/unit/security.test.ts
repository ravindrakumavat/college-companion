import { describe, expect, it } from 'vitest'

import { contentMatchesMime, sniffKind } from '@/lib/files/sniff'
import { createBurstLimiter } from '@/lib/rate-limit'

const bytes = (...values: number[]) => new Uint8Array(values)
const ascii = (text: string) => new Uint8Array([...text].map((c) => c.charCodeAt(0)))

const PDF = ascii('%PDF-1.7\n')
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00)
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10)
const WEBP = new Uint8Array([...ascii('RIFF'), 0x24, 0x00, 0x00, 0x00, ...ascii('WEBP')])
const ZIP = bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00)
const OLE2 = bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)
const HTML = ascii('<!doctype html><script>alert(1)</script>')
const TEXT = ascii('just some plain text notes')
const EXE = bytes(0x4d, 0x5a, 0x90, 0x00) // MZ header

describe('sniffKind', () => {
  it('identifies each supported type by magic bytes', () => {
    expect(sniffKind(PDF)).toBe('pdf')
    expect(sniffKind(PNG)).toBe('png')
    expect(sniffKind(JPEG)).toBe('jpeg')
    expect(sniffKind(WEBP)).toBe('webp')
    expect(sniffKind(ZIP)).toBe('zip')
    expect(sniffKind(OLE2)).toBe('ole2')
  })

  it('returns unknown for html, text, executables and empty input', () => {
    expect(sniffKind(HTML)).toBe('unknown')
    expect(sniffKind(TEXT)).toBe('unknown')
    expect(sniffKind(EXE)).toBe('unknown')
    expect(sniffKind(new Uint8Array())).toBe('unknown')
    expect(sniffKind(ascii('%PD'))).toBe('unknown')
  })
})

describe('contentMatchesMime', () => {
  it('accepts content that matches the claimed type', () => {
    expect(contentMatchesMime(PDF, 'application/pdf')).toBe(true)
    expect(contentMatchesMime(PNG, 'image/png')).toBe(true)
    expect(contentMatchesMime(JPEG, 'image/jpeg')).toBe(true)
    expect(contentMatchesMime(WEBP, 'image/webp')).toBe(true)
  })

  it('accepts container families: zip for docx/pptx, OLE2 for doc/ppt', () => {
    expect(
      contentMatchesMime(
        ZIP,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    ).toBe(true)
    expect(
      contentMatchesMime(
        ZIP,
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ),
    ).toBe(true)
    expect(contentMatchesMime(ZIP, 'application/zip')).toBe(true)
    expect(contentMatchesMime(OLE2, 'application/msword')).toBe(true)
    expect(contentMatchesMime(OLE2, 'application/vnd.ms-powerpoint')).toBe(true)
  })

  it('rejects mismatched content vs claimed type', () => {
    // HTML payload renamed to .pdf — the type-confusion case.
    expect(contentMatchesMime(HTML, 'application/pdf')).toBe(false)
    expect(contentMatchesMime(EXE, 'image/png')).toBe(false)
    expect(contentMatchesMime(PNG, 'application/pdf')).toBe(false)
    expect(contentMatchesMime(PDF, 'image/png')).toBe(false)
    expect(contentMatchesMime(ZIP, 'application/pdf')).toBe(false)
  })

  it('rejects plain text however it is claimed (.txt is not accepted)', () => {
    expect(contentMatchesMime(TEXT, 'text/plain')).toBe(false)
    expect(contentMatchesMime(TEXT, 'application/pdf')).toBe(false)
  })

  it('rejects claimed types it cannot sniff', () => {
    expect(contentMatchesMime(PDF, 'application/octet-stream')).toBe(false)
    expect(contentMatchesMime(PDF, '')).toBe(false)
  })
})

describe('createBurstLimiter', () => {
  it('allows up to the limit, then refuses within the window', () => {
    const limiter = createBurstLimiter(3, 60_000)
    expect(limiter.allow('1.2.3.4', 0)).toBe(true)
    expect(limiter.allow('1.2.3.4', 1_000)).toBe(true)
    expect(limiter.allow('1.2.3.4', 2_000)).toBe(true)
    expect(limiter.allow('1.2.3.4', 3_000)).toBe(false)
  })

  it('tracks keys independently and resets after the window', () => {
    const limiter = createBurstLimiter(1, 60_000)
    expect(limiter.allow('1.2.3.4', 0)).toBe(true)
    expect(limiter.allow('5.6.7.8', 0)).toBe(true)
    expect(limiter.allow('1.2.3.4', 30_000)).toBe(false)
    expect(limiter.allow('1.2.3.4', 60_001)).toBe(true)
  })
})
