// The uploaded file for a form field, or null when the field is
// absent or the file is empty. Shared by the student and import
// actions — one spelling, so the two cannot drift.
export function fileFrom(formData: FormData, key: string): File | null {
  const value = formData.get(key)
  return value instanceof File && value.size > 0 ? value : null
}
