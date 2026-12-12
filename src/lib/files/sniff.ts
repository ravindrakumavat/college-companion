// Upload content sniffing (Phase 4, D2). Pure module (no
// 'server-only') so unit tests can import it.
//
// The browser-reported MIME type and the file extension are both
// attacker-controlled: a student can rename anything to .pdf.
// Before bytes reach Blob storage we check the magic bytes against
// the claimed type and reject mismatches. This is not malware
// scanning (that stays a provider plug-in, files labelled UNSCANNED
// until then) — it stops type confusion, e.g. an HTML/JS payload
// stored and later served as a "PDF", or an executable renamed to
// .png for the college logo.
//
// Families that share a container cannot be told apart by magic
// bytes alone, and are accepted as a family:
// - ZIP container: .zip, .docx, .pptx (OOXML is a zip). A plain zip
//   renamed .docx passes; it is inert when opened as a document.
// - OLE2 compound file: legacy .doc, .ppt.

export type SniffedKind = 'pdf' | 'png' | 'jpeg' | 'webp' | 'zip' | 'ole2' | 'unknown'

/** Bytes needed to identify every supported kind (WebP needs 12). */
export const SNIFF_BYTES = 16

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false
  return signature.every((b, i) => bytes[offset + i] === b)
}

function ascii(bytes: Uint8Array, text: string, offset = 0): boolean {
  return startsWith(
    bytes,
    [...text].map((c) => c.charCodeAt(0)),
    offset,
  )
}

/** Identify a file from its first bytes. Unknown = not a supported type. */
export function sniffKind(bytes: Uint8Array): SniffedKind {
  if (ascii(bytes, '%PDF-')) return 'pdf'
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (ascii(bytes, 'RIFF') && ascii(bytes, 'WEBP', 8)) return 'webp'
  // ZIP local file header; also empty-archive (PK\x05\x06) and
  // spanned-archive (PK\x07\x08) signatures.
  if (
    startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
    startsWith(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
    startsWith(bytes, [0x50, 0x4b, 0x07, 0x08])
  ) {
    return 'zip'
  }
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'ole2'
  return 'unknown'
}

const MIME_TO_KIND: Record<string, SniffedKind> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/webp': 'webp',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'zip',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'zip',
  'application/msword': 'ole2',
  'application/vnd.ms-powerpoint': 'ole2',
}

/**
 * True when the content matches the claimed MIME type. A claimed
 * type we do not know how to sniff is rejected (the allowlists in
 * storage.ts contain only sniffable types — keep it that way).
 */
export function contentMatchesMime(bytes: Uint8Array, claimedMime: string): boolean {
  const expected = MIME_TO_KIND[claimedMime]
  if (!expected) return false
  return sniffKind(bytes) === expected
}
