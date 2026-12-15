'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'

import { cn } from '@/lib/utils'

/**
 * Motion primitives — fluid dynamics pass (2026-12-15 evening,
 * Ravindra: "add some fluid dynamics"). Spring-feel without
 * bounce: critically-damped counter curve, fast stagger (total
 * entrance <400ms so dashboards feel instant), morphing solid-grey
 * ink blobs. Transform/opacity only; reduced-motion respected.
 */

/** Shared framer-motion spring: stiff, critically damped, no overshoot. */
export const FLUID_SPRING = { type: 'spring', stiffness: 380, damping: 34, mass: 0.9 } as const
export const FLUID_SPRING_SOFT = { type: 'spring', stiffness: 300, damping: 32, mass: 1 } as const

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
  duration = 750,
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
      // Critically-damped spring response: fast attack, fluid settle.
      const w = 6.5
      const eased = p >= 1 ? 1 : 1 - (1 + w * p) * Math.exp(-w * p)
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
      style={{ animationDelay: `${Math.min(index, 6) * 45}ms` }}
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

/**
 * Fluid ink-blob backdrop: solid grey morphing shapes (no gradient,
 * no glass). Pure CSS transform/border-radius morph; pauses under
 * reduced-motion (globals.css). Decorative only.
 */
export function FluidBlob({
  className,
  parallax = false,
}: {
  className?: string
  parallax?: boolean
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  React.useEffect(() => {
    if (!parallax || reduced) return
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        if (ref.current) {
          // Subtle scroll-linked drift, transform only.
          ref.current.style.transform = `translate3d(0, ${Math.min(window.scrollY, 600) * 0.08}px, 0)`
        }
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [parallax, reduced])
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}
    >
      <div className="animate-blob absolute -top-24 -right-24 h-96 w-96 bg-neutral-200 dark:bg-neutral-800" />
      <div className="animate-blob-drift absolute top-1/3 -left-32 h-80 w-80 rounded-full bg-neutral-300 dark:bg-neutral-700" />
      <div className="animate-blob absolute right-1/4 -bottom-32 h-72 w-72 bg-neutral-100 [animation-delay:-6s] dark:bg-neutral-900" />
    </div>
  )
}
