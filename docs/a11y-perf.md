# Accessibility & performance pass (Phase 4, D4)

Code-level audit 2026-12-12. Readability/eye-strain is a product
requirement, so contrast and focus visibility were checked, not
just screen-reader labels. A real-device Lighthouse run (mid-range
Android, 4G) still needs Ravindra's phone/browser — items marked
⬜ below.

## Fixed in D4

- **Skip-to-content link** in the root layout (visible on focus),
  with `id="main-content"` on the app shell, auth layout, landing,
  legal pages and /status. Keyboard users no longer tab through
  the whole sidebar on every page.
- **Search inputs labelled**: placeholder-only search boxes got
  `aria-label`s (assignments, notes, faculty announcements/notes,
  structure, faculty assignments, topbar). Admin users search
  already had one.
- **Companion textarea labelled** (`aria-label`), placeholder is
  no longer its only name.
- **App-segment loading skeleton** (`src/app/(app)/loading.tsx`):
  page transitions keep the shell mounted instead of flashing the
  root skeleton; `aria-busy` + label for assistive tech.
- **/status page** uses semantic landmarks, `dl` for facts, icons
  `aria-hidden` (status is in text, not colour alone).

## Checked, already good

- Icon-only buttons carry `aria-label` or sr-only text (topbar
  menu/companion/account, dialog/sheet close, admin row actions,
  companion send).
- Form fields use `<Label htmlFor>` (102 usages) — labels are
  programmatically associated, not placeholder-only, outside the
  search boxes fixed above.
- Focus states: Button/Input/etc. ship `focus-visible` rings;
  global `outline-ring/50` base. Menus/dialogs/sheets are Base UI
  (focus trap, Esc, arrow keys handled by the primitive).
- Contrast: `--muted-foreground` oklch(0.5) on white ≈ 4.6:1
  (WCAG AA for normal text); dark oklch(0.7) on oklch(0.16) ≈
  7:1. Primary buttons white-on-oklch(0.55) ≈ 4.5:1.
- `lang="en"`, semantic headings, alt/aria on decorative icons.

## Bundle (production build, 2026-12-12)

Next 16/Turbopack no longer prints per-route First Load JS.
Measured from `.next/static`: **3.2 MB total** JS+CSS assets
(uncompressed, all routes combined — no single page downloads
this). Largest chunks: 432 KB, 228 KB, 120 KB, 112 KB, 108 KB
(framework + shared UI + framer-motion dominate). No whole-library
imports found (no lodash/moment/recharts; lucide is per-icon).
Gzip/Brotli on Vercel cuts wire size roughly 3–4×.

Watch items, not blockers:

- framer-motion is the biggest discretionary dependency; if the
  landing page feels heavy on 4G, lazy-load its animations or
  drop to CSS transitions there (authed pages barely use it).
- Dynamic rendering everywhere (D2 nonce CSP) trades static
  caching for security; TTFB on public pages is the cost. Revisit
  only with a CSP design that keeps script-src strict.

## Remaining ⬜

- ⬜ Lighthouse on a mid-range Android over 4G (landing, login,
  dashboard, timetable) — needs a real device/browser session.
- ⬜ Screen-reader smoke test (NVDA/VoiceOver): login → dashboard
  → mark attendance → submit assignment.
- ⬜ 200% zoom / 320px width check on timetable + admin tables
  (horizontal scroll regions need keyboard focusability review).
- ⬜ `prefers-reduced-motion` audit for framer-motion animations.
