import 'server-only'

import { prisma } from '@/lib/prisma'

// Virus-scan adapter (Phase 1, T3). The interface is the seam a real
// provider plugs into later: a scanner takes a stored file and
// returns a verdict. With no provider configured, getFileScanner()
// returns NoFileScanner, whose scan returns null — "no scan
// performed" — and the File row stays UNSCANNED. Nothing in Phase 1
// blocks a download on scan status; unscanned files are labelled as
// such in the UI instead.
//
// A future provider implementation (e.g. a scan API) only has to
// implement FileScanner and be returned from getFileScanner() when
// its key is configured. It must never throw for a single file in a
// way that fails the upload that already succeeded —
// scanUploadedFile treats scanner errors as "leave UNSCANNED".

export type ScanVerdict = 'CLEAN' | 'INFECTED'

export interface FileScanner {
  /**
   * Scan a stored file. Returns a verdict, or null when no scan was
   * performed (no provider configured).
   */
  scan(input: {
    fileId: string
    storageKey: string
    mimeType: string
    sizeBytes: number
  }): Promise<ScanVerdict | null>
}

class NoFileScanner implements FileScanner {
  async scan(): Promise<null> {
    return null
  }
}

export function getFileScanner(): FileScanner {
  return new NoFileScanner()
}

/**
 * Best-effort scan step for a freshly uploaded file: run the
 * scanner and record its verdict (with scannedAt) on the File row.
 * Never throws and never fails the upload — a scanner failure or a
 * missing provider leaves the file UNSCANNED.
 */
export async function scanUploadedFile(fileId: string): Promise<void> {
  try {
    const file = await prisma.file.findUnique({
      where: { id: fileId },
      select: { storageKey: true, mimeType: true, sizeBytes: true, deletedAt: true },
    })
    if (!file || file.deletedAt) return
    const verdict = await getFileScanner().scan({
      fileId,
      storageKey: file.storageKey,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    })
    if (!verdict) return
    await prisma.file.update({
      where: { id: fileId },
      data: { scanStatus: verdict, scannedAt: new Date() },
    })
  } catch (error) {
    console.error('File scan failed:', error)
  }
}
