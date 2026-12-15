'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'

import { cn } from '@/lib/utils'

/**
 * Sentinel motion primitives (2026-12-15): calm count-ups, stagger
 * rise, page fade-slide. All respect prefers-reduced-motion (CSS
 * kills keyframe animation; the counter checks matchMedia itself).
 */

export function usePrefersReducedMotion() {
  return React.useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  )
}

/**
 * Animates the numeric part of a value ("92%", "209", "₹49,999",
 * "18/20" animates the first number only). Non-numeric values
 * render as-is. Final text always equals the exact input string,
 * so formatting (commas, decimals, suffixes) is preserved.
 */
export function AnimatedNumber({
  value,
  duration = 900,
  className,
}: {
  value: string | number
  duration?: number
  className?: string
}) {
  const text = String(value)
  const match = text.match(/-?[\d,]+(?:\.\d+)?/)
  const reduced = usePrefersReducedMotion()
  const ref = React.useRef<HTMLSpanElement>(null)
  // First paint is the zero-formatted value ("0%", "0.00"), never
  // the final number — otherwise the real value flashes, drops to
  // zero, and counts back up, which reads as placeholder data.
  const initial = match
    ? `${text.slice(0, match.index)}${(0).toFixed(
        match[0].includes('.') ? (match[0].split('.')[1]?.length ?? 0) : 0,
      )}${text.slice((match.index ?? 0) + match[0].length)}`
    : text

  React.useEffect(() => {
    const node = ref.current
    if (!node) return
    if (!match || reduced) {
      node.textContent = text
      return
    }
    const raw = match[0]
    const target = Number(raw.replace(/,/g, ''))
    if (!Number.isFinite(target) || target === 0) {
      node.textContent = text
      return
    }
    const decimals = raw.includes('.') ? (raw.split('.')[1]?.length ?? 0) : 0
    const grouped = raw.includes(',')
    const prefix = text.slice(0, match.index)
    const suffix = text.slice((match.index ?? 0) + raw.length)
    let raf = 0
    let last = ''
    const t0 = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration)
      const eased = p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)
      if (p >= 1) {
        node.textContent = text
        return
      }
      const current = target * eased
      const formatted = grouped
        ? Math.round(current).toLocaleString('en-IN')
        : current.toFixed(decimals)
      const next = `${prefix}${formatted}${suffix}`
      // Direct DOM write, only when the visible text changes —
      // no React re-render per frame.
      if (next !== last) {
        last = next
        node.textContent = next
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, duration, reduced])

  return (
    <span className={cn('tabular-nums', className)} aria-label={text}>
      <span aria-hidden="true" ref={ref}>
        {initial}
      </span>
    </span>
  )
}

/** Stagger-rise wrapper; index drives the delay (capped). */
export function Reveal({
  index = 0,
  className,
  children,
}: {
  index?: number
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn('animate-rise', className)}
      style={{ animationDelay: `${Math.min(index, 8) * 75}ms` }}
    >
      {children}
    </div>
  )
}

/** Fade-slide on every route change (keyed by pathname). */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  return (
    <div key={pathname} className="animate-page-in">
      {children}
    </div>
  )
}

/**
 * Once-only reveal when scrolled into view (IntersectionObserver,
 * unobserves after firing — no scroll-linked JS, no parallax).
 */
export function RevealInView({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [shown, setShown] = React.useState(false)
  // Content is visible in SSR/no-JS; only hide once JS arms the
  // observer, so a script failure never blanks the page.
  const [armed, setArmed] = React.useState(false)
  React.useEffect(() => {
    const node = ref.current
    if (!node) return
    setArmed(true)
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShown(true)
          io.unobserve(node)
        }
      },
      { rootMargin: '-60px' },
    )
    io.observe(node)
    return () => io.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      className={cn(shown && 'animate-rise', armed && !shown && 'opacity-0', className)}
    >
      {children}
    </div>
  )
}
