// File storage abstraction (Phase 1 spec: Vercel Blob, per-college
// prefixes, short-lived signed URLs). T3 backs it with Vercel Blob
// when BLOB_READ_WRITE_TOKEN is set; without it, getFileStorage()
// returns a NotConfiguredStorage that throws
// StorageNotConfiguredError for every operation. Callers turn that
// into an honest "not available yet" message — uploads and downloads
// are never faked with in-memory or local-disk storage pretending to
// be real.
//
// The store is PRIVATE (college-companion-files, 1 GB free tier), so
// there is no public permanent URL for any student file. Downloads
// go through a short-lived presigned URL minted server-side (see
// VercelBlobStorage.downloadUrl), after the caller's permission
// check in GET /api/files/[id].

import 'server-only'

import { BlobNotFoundError, del, issueSignedToken, presignUrl, put } from '@vercel/blob'

import { SNIFF_BYTES, contentMatchesMime } from './sniff'

export { BlobNotFoundError }

/**
 * Marker for seeded File rows whose storage key points at nothing
 * real: the seed writes placeholder keys under this prefix for demo
 * files that were never uploaded to Blob. They occupy zero Blob
 * bytes, so the quota sum excludes them (see quota.ts), and the
 * download route answers 404 for them instead of minting a signed
 * URL for a nonexistent pathname. Real uploads never use this
 * prefix — buildStorageKey always starts with `college-<id>/`.
 */
export const PLACEHOLDER_STORAGE_KEY_PREFIX = 'demo/'

export class StorageNotConfiguredError extends Error {
  constructor() {
    super('File storage is not set up yet — the Vercel Blob store has not been created.')
    this.name = 'StorageNotConfiguredError'
  }
}

/**
 * Which per-college prefix a stored file lives under. Assignment
 * attachments (Phase 2, F2) live under `assignments/<assignmentId>/`
 * — the assignment id IS the linkage: the File model has no
 * assignmentId column and Phase 2 adds no schema changes, so the
 * storage key carries it (see assignmentFileKeyPrefix below). The
 * prefix is exact and unambiguous — no other kind writes under it —
 * and the per-assignment grouping keeps one class's attachments from
 * ever appearing on another assignment. If a File.assignmentId
 * column is ever added, the prefix becomes redundant, not wrong.
 *
 * `branding` (A5) is the college logo: one key per upload,
 * `college-<id>/branding/logo-<uuid>` (see brandingLogoKey). The
 * logo is a College.logoUrl pathname, not a File row — it is college
 * branding, not a user file, so it does not count toward the
 * per-college file quota and never appears in file lists.
 */
export type StorageKind = 'notes' | 'submissions' | 'assignments' | 'branding'

export type UploadInput = {
  collegeId: string
  ownerId: string
  /** Which per-college prefix the file lives under. */
  kind: StorageKind
  /** Required when kind is 'assignments': the assignment the file
   * belongs to. It becomes part of the storage key (see above). */
  assignmentId?: string
  fileName: string
  mimeType: string
  sizeBytes: number
  /** The browser File object, passed straight through to the provider. */
  file: File
}

export type StoredFileRef = {
  /** Provider key, e.g. `college-<id>/notes/<cuid>/name.pdf`. */
  key: string
  sizeBytes: number
}

export interface FileStorage {
  upload(input: UploadInput): Promise<StoredFileRef>
  /** Short-lived signed URL for a download (after the caller's permission check). */
  downloadUrl(key: string): Promise<string>
  delete(key: string): Promise<void>
}

class NotConfiguredStorage implements FileStorage {
  upload(): Promise<StoredFileRef> {
    return Promise.reject(new StorageNotConfiguredError())
  }

  downloadUrl(): Promise<string> {
    return Promise.reject(new StorageNotConfiguredError())
  }

  delete(): Promise<void> {
    return Promise.reject(new StorageNotConfiguredError())
  }
}

/**
 * The storage backend for this deployment. Returns the Vercel Blob
 * implementation when BLOB_READ_WRITE_TOKEN is set, otherwise the
 * not-configured implementation. Callers must not branch on the
 * implementation — they handle StorageNotConfiguredError the same
 * way everywhere.
 */
export function getFileStorage(): FileStorage {
  if (process.env.BLOB_READ_WRITE_TOKEN) return new VercelBlobStorage()
  return new NotConfiguredStorage()
}

/**
 * How long a minted download URL stays usable. Five minutes is
 * enough for the browser to follow the redirect from
 * GET /api/files/[id] and start the download, and short enough
 * that a leaked URL is useless almost immediately.
 */
const SIGNED_URL_TTL_MS = 5 * 60 * 1000

/**
 * Vercel Blob backend (@vercel/blob 2.9.0). Blobs are uploaded with
 * `access: 'private'` into the college-companion-files store, so
 * they are never reachable by URL without authentication.
 *
 * Downloads do NOT use the blob's permanent URL (there is no usable
 * one for a private blob). Instead downloadUrl mints a short-lived
 * signed URL with the SDK's delegation flow: issueSignedToken scopes
 * a token to this one pathname for `get` only, then presignUrl
 * builds a URL that expires after SIGNED_URL_TTL_MS. The SDK's
 * getDownloadUrl only appends `?download=1` and signs nothing, so
 * it is not used here. All SDK calls read BLOB_READ_WRITE_TOKEN
 * from the environment by default.
 */
class VercelBlobStorage implements FileStorage {
  async upload(input: UploadInput): Promise<StoredFileRef> {
    const key = buildStorageKey(input.collegeId, input.kind, input.fileName, input.assignmentId)
    const blob = await put(key, input.file, {
      access: 'private',
      contentType: input.mimeType || mimeFromFileName(input.fileName),
    })
    // The SDK's PutBlobResult carries no size (url, pathname,
    // contentType, etag only), so there is no provider-confirmed
    // size to return. input.sizeBytes is the size of the File as
    // parsed server-side from the multipart upload — the actual
    // bytes received and stored — not a number the browser asserted.
    return { key: blob.pathname, sizeBytes: input.sizeBytes }
  }

  async downloadUrl(key: string): Promise<string> {
    const validUntil = Date.now() + SIGNED_URL_TTL_MS
    const token = await issueSignedToken({
      pathname: key,
      operations: ['get'],
      validUntil,
    })
    const { presignedUrl } = await presignUrl(token, {
      operation: 'get',
      pathname: key,
      access: 'private',
      validUntil,
    })
    return presignedUrl
  }

  async delete(key: string): Promise<void> {
    try {
      await del(key)
    } catch (error) {
      // Deleting a blob that is already gone is not a failure —
      // resubmits and note deletes must not break on it. Anything
      // else is a real failure and is rethrown for the caller.
      if (isBlobNotFound(error)) return
      throw error
    }
  }
}

/** The SDK throws a typed BlobNotFoundError ("The requested blob does not exist") for a missing blob. */
function isBlobNotFound(error: unknown): boolean {
  return error instanceof BlobNotFoundError
}

/**
 * Best-effort blob deletion for the resubmit / note-delete paths:
 * a blob that was never stored (storage not configured) or is
 * already gone is fine; any other failure is logged and never
 * fails the action it was called from.
 */
export async function deleteBlobBestEffort(storage: FileStorage, key: string): Promise<void> {
  try {
    await storage.delete(key)
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) return
    console.error('Failed to delete stored blob:', key, error)
  }
}

// ---------------------------------------------------------------------------
// Upload validation — shared by assignment submissions and note uploads.
// Type is checked by MIME type, falling back to the file extension when
// the browser reports no MIME type, AND by content (magic bytes, D2):
// the claimed type must match the actual bytes. Virus scanning remains
// a provider plug-in (scan.ts); files stay labelled UNSCANNED until then.
// ---------------------------------------------------------------------------

export const FILE_LIMITS = {
  maxBytes: 10 * 1024 * 1024, // 10 MB for notes and submissions alike
  noteMimeTypes: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ],
  submissionMimeTypes: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
    'application/x-zip-compressed',
    'image/png',
    'image/jpeg',
  ],
  // College logo (A5): same 10 MB family as notes, image types only.
  logoMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
} as const

const EXTENSION_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
}

/** MIME type from the file extension — used when the browser reports none. */
export function mimeFromFileName(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  return EXTENSION_TO_MIME[ext] ?? 'application/octet-stream'
}

/**
 * Note type from the MIME type (falling back to the extension when
 * the browser reports none) — one mapping, shared by the student and
 * faculty note uploads so the two cannot drift.
 */
export function noteTypeFromMime(mimeType: string, fileName: string): 'PDF' | 'DOC' | 'SLIDES' {
  const mime = mimeType || mimeFromFileName(fileName)
  if (mime.includes('presentation') || mime.includes('powerpoint')) return 'SLIDES'
  if (mime.includes('word') || mime.includes('msword')) return 'DOC'
  return 'PDF'
}

/** Error message when the file is not acceptable, or null when it is. */
export function validateUploadFile(file: File, allowedMimeTypes: readonly string[]): string | null {
  if (file.size <= 0) return 'That file is empty.'
  if (file.size > FILE_LIMITS.maxBytes) {
    return `That file is over the ${FILE_LIMITS.maxBytes / (1024 * 1024)} MB limit.`
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const mime = file.type || EXTENSION_TO_MIME[ext] || ''
  if (!allowedMimeTypes.includes(mime)) {
    return 'That file type is not accepted here.'
  }
  return null
}

/**
 * Full upload validation: size + allowlist (validateUploadFile),
 * then magic-byte verification that the content really is the
 * claimed type (D2). Every upload path must use this, not the sync
 * check alone — MIME type and extension are client-controlled.
 */
export async function validateUploadContent(
  file: File,
  allowedMimeTypes: readonly string[],
): Promise<string | null> {
  const problem = validateUploadFile(file, allowedMimeTypes)
  if (problem) return problem
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const mime = file.type || EXTENSION_TO_MIME[ext] || ''
  const head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer())
  if (!contentMatchesMime(head, mime)) {
    return 'That file does not look like the type it claims to be. Export it again and re-upload.'
  }
  return null
}

/** Storage key with the per-college prefix (no slug lookup needed). */
export function buildStorageKey(
  collegeId: string,
  kind: StorageKind,
  fileName: string,
  assignmentId?: string,
): string {
  const safe = fileName.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120) || 'file'
  if (kind === 'assignments' && assignmentId) {
    return `college-${collegeId}/assignments/${assignmentId}/${crypto.randomUUID()}/${safe}`
  }
  // The logo key carries no original filename (spec A5): the uuid is
  // the whole leaf name, so a re-upload never collides with the old
  // logo and the old blob can be deleted by key.
  if (kind === 'branding') {
    return brandingLogoKey(collegeId)
  }
  return `college-${collegeId}/${kind}/${crypto.randomUUID()}/${safe}`
}

/** Storage key for a college logo upload (A5): exactly
 * `college-<id>/branding/logo-<uuid>`, per the spec. No file
 * extension — the content type is set at upload, and the logo is
 * served through GET /api/college/logo, never by key. */
export function brandingLogoKey(collegeId: string): string {
  return `college-${collegeId}/branding/logo-${crypto.randomUUID()}`
}

/** Prefix of every file attached to one assignment (see the
 * StorageKind note above). A File row belongs to the assignment
 * exactly when its storageKey starts with this prefix. */
export function assignmentFileKeyPrefix(collegeId: string, assignmentId: string): string {
  return `college-${collegeId}/assignments/${assignmentId}/`
}

/** The assignment id a stored file belongs to, or null when the key
 * is not an assignment-attachment key. The id is the third path
 * segment: college-<id>/assignments/<assignmentId>/<uuid>/<name>. */
export function assignmentIdFromStorageKey(key: string): string | null {
  const parts = key.split('/')
  if (parts.length < 4 || parts[1] !== 'assignments') return null
  return parts[2] ?? null
}
