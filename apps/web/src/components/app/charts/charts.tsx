"use client"

// Charts for the product app, drawn as SVG against the design tokens. They follow the
// dataviz rules this repo adopted: series colours in a fixed, validated order
// (--viz-1…5), thin marks, 4px rounded data-ends on a square baseline, a 2px surface gap
// between touching fills, hairline recessive grids, a hover layer on every chart, a
// legend whenever there are two or more series, and a table view for every chart.
import { TableIcon } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react"

import { cn } from "@/lib/utils"

export type Series = { key: string; label: string; color: string }

function useWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return width
}

function niceMax(value: number) {
  if (value <= 0) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(value)))
  const f = value / exp
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return nice * exp
}

/** Round tick values (0, 50, 100…) with a top tick at or above `max`. */
function niceTicks(max: number, count = 4) {
  const raw = Math.max(max, 1) / count
  const exp = Math.pow(10, Math.floor(Math.log10(raw)))
  const f = raw / exp
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp
  const top = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v)
  return { top, ticks }
}

function fmtN(n: number) {
  return Math.round(n).toLocaleString("en-US")
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
function shortDate(iso: string) {
  const [, m, d] = iso.split("-").map(Number)
  return `${MONTHS[m - 1]} ${d}`
}
function weekdayOf(iso: string) {
  const [y, m, d] = iso.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** Legend: a swatch that mirrors the mark (rect for bars, line for lines), text in ink. */
export function Legend({ series, kind = "rect" }: { series: Series[]; kind?: "rect" | "line" }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5 text-xs text-ink-2">
          {kind === "rect" ? (
            <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: s.color }} />
          ) : (
            <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
          )}
          {s.label}
        </li>
      ))}
    </ul>
  )
}

function TableToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={open}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs transition-colors hover:bg-paper-sunken hover:text-ink",
        open ? "text-ink" : "text-ink-3",
      )}
    >
      <TableIcon className="size-3.5" strokeWidth={1.75} />
      {open ? "Chart" : "Table"}
    </button>
  )
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const w = 188
  const left = Math.max(0, Math.min(width - w, x - w / 2))
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-0 z-10 rounded-md border border-rule bg-paper-raised px-3 py-2 text-xs shadow-[0_12px_30px_-14px_rgb(21_20_18/0.35)]"
      style={{ left, width: w }}
    >
      {children}
    </div>
  )
}

function TooltipRow({
  color,
  label,
  value,
  strong = false,
}: {
  color?: string
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div className="flex items-center gap-2 py-0.5">
      {color ? (
        <span aria-hidden className="h-0.5 w-2.5 rounded-full" style={{ background: color }} />
      ) : null}
      <span className={cn("flex-1 text-ink-3", strong && "text-ink-2")}>{label}</span>
      <span className={cn("font-medium text-ink tabular-nums", strong && "font-semibold")}>
        {value}
      </span>
    </div>
  )
}

// ── Stacked columns ─────────────────────────────────────────────────────────────

export type StackRow = { date: string } & Record<string, number | string>

export function StackedColumns({
  data,
  series,
  height = 220,
  label,
}: {
  data: StackRow[]
  series: Series[]
  height?: number
  label: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const width = useWidth(ref)
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)

  const totals = data.map((d) => series.reduce((a, s) => a + Number(d[s.key] ?? 0), 0))
  const { top: max, ticks } = niceTicks(Math.max(...totals, 1))
  const left = 36
  const bottom = 22
  const top = 8
  const plotW = Math.max(0, width - left)
  const plotH = height - bottom - top
  const slot = data.length ? plotW / data.length : 0
  const barW = Math.max(2, Math.min(24, slot - 2))
  const y = (v: number) => top + plotH - (v / max) * plotH

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Legend series={series} />
        <TableToggle open={table} onToggle={() => setTable((t) => !t)} />
      </div>
      {table ? (
        <div className="max-h-[260px] overflow-auto rounded-md border border-rule">
          <table className="w-full text-xs">
            <caption className="sr-only">{label}</caption>
            <thead className="sticky top-0 bg-paper-raised">
              <tr className="border-b border-rule text-left text-ink-3">
                <th className="px-3 py-2 font-medium">Day</th>
                {series.map((s) => (
                  <th key={s.key} className="px-3 py-2 text-right font-medium">
                    {s.label}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {data.map((d, i) => (
                <tr key={d.date} className="border-b border-rule last:border-b-0">
                  <td className="px-3 py-1.5 text-ink-2">{shortDate(d.date)}</td>
                  {series.map((s) => (
                    <td key={s.key} className="px-3 py-1.5 text-right text-ink-2">
                      {fmtN(Number(d[s.key] ?? 0))}
                    </td>
                  ))}
                  <td className="px-3 py-1.5 text-right font-medium text-ink">{fmtN(totals[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} className="relative" style={{ height }}>
          {width > 0 ? (
            <svg
              width={width}
              height={height}
              role="img"
              aria-label={label}
              className="block overflow-visible"
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={left}
                    x2={width}
                    y1={y(t)}
                    y2={y(t)}
                    stroke="var(--rule)"
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                  <text
                    x={left - 8}
                    y={y(t)}
                    dy="0.32em"
                    textAnchor="end"
                    className="fill-ink-3 font-mono text-[10px] tabular-nums"
                  >
                    {fmtN(t)}
                  </text>
                </g>
              ))}
              {data.map((d, i) => {
                const x = left + i * slot + (slot - barW) / 2
                let acc = 0
                const segments = series
                  .map((s) => ({ s, v: Number(d[s.key] ?? 0) }))
                  .filter((seg) => seg.v > 0)
                return (
                  <g
                    key={d.date}
                    opacity={hover === null || hover === i ? 1 : 0.45}
                    className="transition-opacity duration-150"
                  >
                    {segments.map((seg, si) => {
                      const y1 = y(acc)
                      acc += seg.v
                      const y0 = y(acc)
                      const isTop = si === segments.length - 1
                      const h = Math.max(0, y1 - y0 - (si === 0 ? 0 : 2))
                      if (h <= 0) return null
                      const yy = y0
                      if (!isTop || h < 4) {
                        return (
                          <rect
                            key={seg.s.key}
                            x={x}
                            y={yy}
                            width={barW}
                            height={h}
                            fill={seg.s.color}
                          />
                        )
                      }
                      const r = Math.min(4, barW / 2)
                      return (
                        <path
                          key={seg.s.key}
                          fill={seg.s.color}
                          d={`M${x},${yy + h} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + barW - r} Q${x + barW},${yy} ${x + barW},${yy + r} V${yy + h} Z`}
                        />
                      )
                    })}
                  </g>
                )
              })}
              <line
                x1={left}
                x2={width}
                y1={top + plotH}
                y2={top + plotH}
                stroke="var(--rule-strong)"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
              {data.map((d, i) =>
                weekdayOf(d.date) === 1 || (data.length <= 10 && i % 1 === 0) ? (
                  <text
                    key={d.date}
                    x={left + i * slot + slot / 2}
                    y={height - 6}
                    textAnchor="middle"
                    className="fill-ink-3 font-mono text-[10px]"
                  >
                    {shortDate(d.date)}
                  </text>
                ) : null,
              )}
              {data.map((d, i) => (
                <rect
                  key={`hit-${d.date}`}
                  x={left + i * slot}
                  y={top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${shortDate(d.date)}: ${fmtN(totals[i])} questions`}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="outline-none"
                />
              ))}
            </svg>
          ) : null}
          {hover !== null && width > 0 ? (
            <Tooltip x={left + hover * slot + slot / 2} width={width}>
              <p className="mb-1 flex items-baseline justify-between gap-2 border-b border-rule pb-1">
                <span className="font-semibold text-ink tabular-nums">{fmtN(totals[hover])}</span>
                <span className="font-mono text-[10px] text-ink-3">
                  {shortDate(data[hover].date)}
                </span>
              </p>
              {series.map((s) => (
                <TooltipRow
                  key={s.key}
                  color={s.color}
                  label={s.label}
                  value={fmtN(Number(data[hover][s.key] ?? 0))}
                />
              ))}
            </Tooltip>
          ) : null}
        </div>
      )}
    </div>
  )
}

// ── Single-series line with a light area wash ──────────────────────────────────

export function AreaLine({
  data,
  color = "var(--viz-1)",
  height = 180,
  label,
  format = fmtN,
  domain,
}: {
  data: { date: string; value: number }[]
  color?: string
  height?: number
  label: string
  format?: (n: number) => string
  domain?: [number, number]
}) {
  const ref = useRef<HTMLDivElement>(null)
  const width = useWidth(ref)
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const left = 40
  const right = 44
  const top = 10
  const bottom = 22
  const plotW = Math.max(0, width - left - right)
  const plotH = height - top - bottom
  const values = data.map((d) => d.value)
  const [lo, hi] = domain ?? [0, niceMax(Math.max(...values, 1))]
  const x = (i: number) => left + (data.length > 1 ? (i / (data.length - 1)) * plotW : 0)
  const y = (v: number) => top + plotH - ((v - lo) / (hi - lo)) * plotH
  const line = data
    .map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`)
    .join(" ")
  const area = `${line} L${x(data.length - 1)},${top + plotH} L${x(0)},${top + plotH} Z`
  const ticks = [0, 0.5, 1].map((f) => lo + f * (hi - lo))
  const lastI = data.length - 1

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const i = Math.round((px / rect.width) * (data.length - 1))
    setHover(Math.max(0, Math.min(data.length - 1, i)))
  }

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <TableToggle open={table} onToggle={() => setTable((t) => !t)} />
      </div>
      {table ? (
        <div className="max-h-[220px] overflow-auto rounded-md border border-rule">
          <table className="w-full text-xs tabular-nums">
            <caption className="sr-only">{label}</caption>
            <tbody>
              {data.map((d) => (
                <tr key={d.date} className="border-b border-rule last:border-b-0">
                  <td className="px-3 py-1.5 text-ink-2">{shortDate(d.date)}</td>
                  <td className="px-3 py-1.5 text-right text-ink">{format(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} className="relative" style={{ height }}>
          {width > 0 ? (
            <svg
              width={width}
              height={height}
              role="img"
              aria-label={label}
              className="block overflow-visible"
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={left}
                    x2={left + plotW}
                    y1={y(t)}
                    y2={y(t)}
                    stroke="var(--rule)"
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                  <text
                    x={left - 8}
                    y={y(t)}
                    dy="0.32em"
                    textAnchor="end"
                    className="fill-ink-3 font-mono text-[10px]"
                  >
                    {format(t)}
                  </text>
                </g>
              ))}
              <path d={area} fill={color} opacity={0.1} />
              <path
                d={line}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <circle
                cx={x(lastI)}
                cy={y(data[lastI]?.value ?? 0)}
                r={4}
                fill={color}
                stroke="var(--paper-raised)"
                strokeWidth={2}
              />
              <text
                x={x(lastI) + 8}
                y={y(data[lastI]?.value ?? 0)}
                dy="0.32em"
                className="fill-ink font-mono text-[11px] font-medium"
              >
                {format(data[lastI]?.value ?? 0)}
              </text>
              {data.map((d, i) =>
                weekdayOf(d.date) === 1 ? (
                  <text
                    key={d.date}
                    x={x(i)}
                    y={height - 6}
                    textAnchor="middle"
                    className="fill-ink-3 font-mono text-[10px]"
                  >
                    {shortDate(d.date)}
                  </text>
                ) : null,
              )}
              {hover !== null ? (
                <g>
                  <line
                    x1={x(hover)}
                    x2={x(hover)}
                    y1={top}
                    y2={top + plotH}
                    stroke="var(--ink-3)"
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                  <circle
                    cx={x(hover)}
                    cy={y(data[hover].value)}
                    r={4}
                    fill={color}
                    stroke="var(--paper-raised)"
                    strokeWidth={2}
                  />
                </g>
              ) : null}
              <rect
                x={left}
                y={top}
                width={plotW}
                height={plotH}
                fill="transparent"
                tabIndex={0}
                aria-label={label}
                onPointerMove={onMove}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(lastI)}
                onBlur={() => setHover(null)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? lastI) - 1))
                  if (e.key === "ArrowRight") setHover((h) => Math.min(lastI, (h ?? lastI) + 1))
                }}
                className="outline-none"
              />
            </svg>
          ) : null}
          {hover !== null && width > 0 ? (
            <Tooltip x={x(hover)} width={width}>
              <TooltipRow
                color={color}
                label={shortDate(data[hover].date)}
                value={format(data[hover].value)}
                strong
              />
            </Tooltip>
          ) : null}
        </div>
      )}
    </div>
  )
}

// ── Sparkline, bar list, meter, stat tile ──────────────────────────────────────

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const w = 96
  const h = 28
  const max = Math.max(...values)
  const min = Math.min(...values)
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * (w - 6) + 1
  const y = (v: number) => h - 4 - ((v - min) / Math.max(1e-9, max - min)) * (h - 8)
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")
  const last = values.length - 1
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={w}
      height={h}
      aria-hidden
      className={cn("overflow-visible", className)}
    >
      <path
        d={d}
        fill="none"
        stroke="var(--ink-3)"
        strokeOpacity={0.55}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle
        cx={x(last)}
        cy={y(values[last])}
        r={3}
        fill="var(--viz-1)"
        stroke="var(--paper-raised)"
        strokeWidth={1.5}
      />
    </svg>
  )
}

export function BarList({
  items,
  format = fmtN,
  color = "var(--viz-1)",
  max,
}: {
  items: { label: string; value: number; detail?: string; href?: string }[]
  format?: (n: number) => string
  color?: string
  max?: number
}) {
  const top = max ?? Math.max(...items.map((i) => i.value), 1)
  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li
          key={item.label}
          className="group grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] items-center gap-3 text-xs"
        >
          <span className="truncate text-ink-2 group-hover:text-ink" title={item.label}>
            {item.label}
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="h-2.5 min-w-[2px] rounded-r-[3px] transition-opacity group-hover:opacity-80"
              style={{ width: `${(item.value / top) * 100}%`, background: color }}
            />
            <span className="shrink-0 font-medium text-ink tabular-nums">{format(item.value)}</span>
            {item.detail ? <span className="truncate text-ink-3">{item.detail}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function Meter({
  value,
  max,
  label,
  tone = "var(--viz-1)",
}: {
  value: number
  max: number
  label: string
  tone?: string
}) {
  const p = Math.min(1, value / max)
  return (
    <div
      role="meter"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-label={label}
    >
      <div
        className="h-2 overflow-hidden rounded-full"
        style={{ background: `color-mix(in oklab, ${tone} 16%, transparent)` }}
      >
        <div className="h-full rounded-full" style={{ width: `${p * 100}%`, background: tone }} />
      </div>
    </div>
  )
}

export function StatTile({
  label,
  value,
  delta,
  deltaGood = "up",
  note,
  trend,
}: {
  label: string
  value: string
  delta?: number
  deltaGood?: "up" | "down"
  note?: string
  trend?: number[]
}) {
  const good = delta === undefined ? true : deltaGood === "up" ? delta >= 0 : delta <= 0
  return (
    <div className="flex min-w-0 flex-col justify-between gap-3 bg-paper-raised px-4 py-4">
      <p className="text-xs text-ink-3">{label}</p>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[1.75rem] leading-none font-semibold tracking-[-0.02em] text-ink">
            {value}
          </p>
          <p className="mt-2 truncate text-xs">
            {delta !== undefined ? (
              <span className={cn("font-medium", good ? "text-ok" : "text-signal")}>
                {delta >= 0 ? "↑" : "↓"} {Math.abs(Math.round(delta * 100))}%
              </span>
            ) : null}
            {note ? (
              <span className="text-ink-3">
                {delta !== undefined ? " " : ""}
                {note}
              </span>
            ) : null}
          </p>
        </div>
        {trend ? <Sparkline values={trend} className="shrink-0" /> : null}
      </div>
    </div>
  )
}
