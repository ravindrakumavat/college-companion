// Generates PWA PNG icons from src/app/icon.svg at build time.
//
// The PNGs are intentionally NOT committed: our push tooling is
// text-only, so binary icons in git arrived corrupted. `prebuild`
// runs this before every `next build` (locally and on Vercel), and
// public/icons/*.png is gitignored.
//
// sharp ships transitively with Next.js. If it is ever unavailable
// we warn and continue — a missing icon must not break the build.
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceSvg = path.join(root, 'src/app/icon.svg')
const outDir = path.join(root, 'public/icons')

// Brand indigo from icon.svg / manifest theme_color.
const BACKGROUND = { r: 79, g: 70, b: 229, alpha: 1 } // #4f46e5

async function main() {
  let sharp
  try {
    sharp = (await import('sharp')).default
  } catch {
    console.warn('[generate-icons] sharp unavailable — skipping PWA icon generation')
    return
  }

  const svg = await readFile(sourceSvg)
  await mkdir(outDir, { recursive: true })

  // "any" purpose: the SVG as designed (rounded corners, transparent).
  for (const size of [192, 512]) {
    await sharp(svg, { density: 300 })
      .resize(size, size)
      .png()
      .toFile(path.join(outDir, `icon-${size}.png`))
  }

  // Maskable: full-bleed background, artwork at 80% so the glyph
  // stays inside the maskable safe zone (centre 80% circle).
  const maskableInner = Math.round(512 * 0.8)
  const maskableArt = await sharp(svg, { density: 300 })
    .resize(maskableInner, maskableInner)
    .png()
    .toBuffer()
  await sharp({
    create: { width: 512, height: 512, channels: 4, background: BACKGROUND },
  })
    .composite([{ input: maskableArt, gravity: 'centre' }])
    .png()
    .toFile(path.join(outDir, 'icon-maskable-512.png'))

  // Apple touch icon: 180x180, full-bleed (iOS applies its own mask
  // and does not support transparency — flatten onto brand colour).
  await sharp(svg, { density: 300 })
    .resize(180, 180)
    .flatten({ background: BACKGROUND })
    .png()
    .toFile(path.join(outDir, 'apple-touch-icon.png'))

  console.log('[generate-icons] wrote 4 PWA icons to public/icons/')
}

main().catch((error) => {
  console.warn(`[generate-icons] failed, continuing build: ${error.message}`)
})
