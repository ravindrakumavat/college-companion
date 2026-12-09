// File storage abstraction (Phase 1 spec: Vercel Blob, per-college
// prefixes, short-lived signed URLs). T2 builds every upload/download
// path against this interface so T3 can back it with Vercel Blob
// without rework.
//
// The Blob store is NOT created yet and BLOB_READ_WRITE_TOKEN is not
// set, so getFileStorage() returns a NotConfiguredStorage that throws
// StorageNotConfiguredError for every operation. Callers turn that
// into an honest "not available yet" message — uploads and downloads
// are never faked with in-memory or local-disk storage pretending to
// be real.

export class StorageNotConfiguredError extends Error {
  constructor() {
    super('File storage is not set up yet — the Vercel Blob store has not been created.')
    this.name = 'StorageNotConfiguredError'
  }
}

export type UploadInput = {
  collegeId: string
  ownerId: string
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
 * The storage backend for this deployment. Today this is always the
 * not-configured implementation; T3 returns the Vercel Blob
 * implementation here once BLOB_READ_WRITE_TOKEN exists. Callers must
 * not branch on the implementation — they handle
 * StorageNotConfiguredError the same way everywhere.
 */
export function getFileStorage(): FileStorage {
  // T3: `if (process.env.BLOB_READ_WRITE_TOKEN) return new VercelBlobStorage()`
  return new NotConfiguredStorage()
}

// ---------------------------------------------------------------------------
// Upload validation — shared by assignment submissions and note uploads.
// Type is checked by MIME type, falling back to the file extension when
// the browser reports no MIME type. Content-sniffing (verify type by
// content, not extension) and virus scanning belong to T3.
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

/** Storage key with the per-college prefix (no slug lookup needed). */
export function buildStorageKey(
  collegeId: string,
  kind: 'notes' | 'submissions',
  fileName: string,
): string {
  const safe = fileName.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120) || 'file'
  return `college-${collegeId}/${kind}/${crypto.randomUUID()}/${safe}`
}
