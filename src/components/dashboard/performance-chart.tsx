'use client'

import * as React from 'react'

import { performanceSeries } from '@/lib/mock-data'
import { cn } from '@/lib/utils'

/**
 * Lightweight inline SVG dual-line chart — no chart library dependency.
 * Renders attendance % vs assessment score over the last 8 fortnights.
 */
export function PerformanceChart() {
  const data = performanceSeries

  const width = 600
  const height = 220
  const pad = { top: 18, right: 16, bottom: 28, left: 32 }

  const xs = data.map((_, i) => pad.left + (i * (width - pad.left - pad.right)) / (data.length - 1))
  const yScale = (v: number) =>
    pad.top + (1 - (v - 60) / (100 - 60)) * (height - pad.top - pad.bottom)

  const buildPath = (key: 'attendance' | 'score') =>
    data
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xs[i].toFixed(1)},${yScale(d[key]).toFixed(1)}`)
      .join(' ')

  const buildArea = (key: 'attendance' | 'score') => {
    const top = data
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xs[i].toFixed(1)},${yScale(d[key]).toFixed(1)}`)
      .join(' ')
    return `${top} L${xs[xs.length - 1].toFixed(1)},${(height - pad.bottom).toFixed(1)} L${xs[0].toFixed(1)},${(height - pad.bottom).toFixed(1)} Z`
  }

  const ticks = [60, 70, 80, 90, 100]

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-56 w-full"
        role="img"
        aria-label="Attendance and assessment performance over time"
      >
        <defs>
          <linearGradient id="attGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="oklch(0.55 0.21 263)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="oklch(0.55 0.21 263)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="oklch(0.7 0.15 195)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="oklch(0.7 0.15 195)" stopOpacity="0" />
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
            key={d.week}
            x={xs[i]}
            y={height - pad.bottom + 16}
            textAnchor="middle"
            className="fill-muted-foreground text-[10px]"
          >
            {d.week}
          </text>
        ))}

        {/* areas */}
        <path d={buildArea('attendance')} fill="url(#attGrad)" />
        <path d={buildArea('score')} fill="url(#scoreGrad)" />

        {/* lines */}
        <path
          d={buildPath('attendance')}
          className="stroke-blue-500"
          strokeWidth={2.2}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={buildPath('score')}
          className="stroke-cyan-500"
          strokeWidth={2.2}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="0"
        />

        {/* points */}
        {data.map((d, i) => (
          <g key={`p-${d.week}`}>
            <circle cx={xs[i]} cy={yScale(d.attendance)} r="3.4" className="fill-blue-500" />
            <circle cx={xs[i]} cy={yScale(d.score)} r="3.4" className="fill-cyan-500" />
          </g>
        ))}
      </svg>

      <div className="mt-2 flex items-center gap-4 text-xs">
        <Legend label="Attendance" color="bg-blue-500" />
        <Legend label="Assessment score" color="bg-cyan-500" />
      </div>
    </div>
  )
}

function Legend({ label, color }: { label: string; color: string }) {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-2">
      <span className={cn('h-2 w-2 rounded-full', color)} />
      {label}
    </span>
  )
}
