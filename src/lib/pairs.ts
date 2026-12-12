// Exact (subject, section) pair matching — the recurring bug class
// F1/F2/F3/A3 fixed: filtering by the cross product of subject ids
// and section ids shows another section's class/assignment/notes.
// Every scope check goes through pair keys, never separate id lists.

export type SubjectSectionPair = { subjectId: string; sectionId: string }

export function pairKey(subjectId: string, sectionId: string): string {
  return `${subjectId}:${sectionId}`
}

export function pairKeySet(pairs: SubjectSectionPair[]): Set<string> {
  return new Set(pairs.map((p) => pairKey(p.subjectId, p.sectionId)))
}

/** True only for an exact enrolled/assigned pair — (S1,B) does not
 * match a holder of (S1,A) + (S2,B). */
export function matchesExactPair(
  pairs: SubjectSectionPair[],
  subjectId: string,
  sectionId: string,
): boolean {
  return pairKeySet(pairs).has(pairKey(subjectId, sectionId))
}
