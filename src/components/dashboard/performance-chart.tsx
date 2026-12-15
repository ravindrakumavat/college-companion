'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'

export type AttendancePoint = { label: string; attendance: number }

/**
 * Lightweight inline SVG line chart — no chart library dependency.
 * Renders weekly attendance % from real records. There is no score
 * line: no per-week assessment scores exist in the data, so none is
 * invented.
 */
export function PerformanceChart({ data }: { data: AttendancePoint[] }) {
  const width = 600
  const height = 220
  const pad = { top: 18, right: 16, bottom: 28, left: 32 }

  if (data.length === 0) {
    return (
      <p className="text-muted-foreground py-10 text-center text-sm">
        No attendance records yet this term.
      </p>
    )
  }

  const xs =
    data.length === 1
      ? [width / 2]
      : data.map((_, i) => pad.left + (i * (width - pad.left - pad.right)) / (data.length - 1))
  const yScale = (v: number) => pad.top + (1 - v / 100) * (height - pad.top - pad.bottom)

  const buildPath = () =>
    data
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xs[i].toFixed(1)},${yScale(d.attendance).toFixed(1)}`)
      .join(' ')

  const buildArea = () => {
    const top = buildPath()
    return `${top} L${xs[xs.length - 1].toFixed(1)},${(height - pad.bottom).toFixed(1)} L${xs[0].toFixed(1)},${(height - pad.bottom).toFixed(1)} Z`
  }

  const ticks = [0, 25, 50, 75, 100]

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-56 w-full"
        role="img"
        aria-label="Weekly attendance over time"
      >
        <defs>
          <linearGradient id="attGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="oklch(0.68 0.13 235)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="oklch(0.68 0.13 235)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* gridlines */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={yScale(t)}
              y2={yScale(t)}
              className="stroke-border"
              strokeDasharray="3 4"
              strokeWidth={1}
            />
            <text
              x={pad.left - 8}
              y={yScale(t) + 3}
              textAnchor="end"
              className="fill-muted-foreground text-[10px]"
            >
              {t}
            </text>
          </g>
        ))}

        {/* x labels */}
        {data.map((d, i) => (
          <text
            key={`${d.label}-${i}`}
            x={xs[i]}
            y={height - pad.bottom + 16}
            textAnchor="middle"
            className="fill-muted-foreground text-[10px]"
          >
            {d.label}
          </text>
        ))}

        {/* area */}
        <path d={buildArea()} fill="url(#attGrad)" className="animate-fade-in" />

        {/* line */}
        <path
          d={buildPath()}
          className="stroke-[#0ea5e9]"
          strokeWidth={2.5}
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={1}
          style={{ animation: 'cc-line-draw 1.4s 0.2s cubic-bezier(0.22,1,0.36,1) forwards' }}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* points */}
        {data.map((d, i) => (
          <circle
            key={`p-${d.label}-${i}`}
            cx={xs[i]}
            cy={yScale(d.attendance)}
            r="3.4"
            className="animate-fade-in fill-[#0ea5e9]"
          />
        ))}
      </svg>

      <div className="mt-2 flex items-center gap-4 text-xs">
        <span className="text-muted-foreground inline-flex items-center gap-2">
          <span className={cn('h-2 w-2 rounded-full', 'bg-[#0ea5e9]')} />
          Attendance
        </span>
      </div>
    </div>
  )
}
