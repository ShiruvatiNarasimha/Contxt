"use client"

import { ExternalLinkIcon, LockIcon, MessageSquareTextIcon, SearchIcon } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"

import { appName, type AppId } from "@/lib/demo/providers"
import { fmtDate } from "@/lib/demo/time"
import { wallClock } from "@/lib/format"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { PageBody, Pill } from "../common/page"
import { useAppSession } from "../shell/session-context"

type Result = {
  id: string
  app: AppId
  kind: string
  title: string
  location: string
  date: string
  author: string
  text: string
  url: string
  status: string | null
  audience: string
  score: number
  matched: string[]
  entities: string[]
}

const APPS: AppId[] = [
  "slack",
  "teams",
  "gmail",
  "docs",
  "meet",
  "notion",
  "linear",
  "github",
  "hubspot",
]
const EXAMPLES = [
  "atlas load test",
  "acme sso",
  "trial length",
  "pellam entra",
  "settle-daily",
  "refunds",
]

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>
  const escaped = terms
    .filter((t) => t.length > 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  if (!escaped.length) return <>{text}</>
  const re = new RegExp(`(\\b(?:${escaped.join("|")})\\w*)`, "gi")
  const parts = text.split(re)
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded-[2px] bg-signal-soft px-px text-ink">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  )
}

export function SearchView() {
  const { base, workspace } = useAppSession()
  const zone = workspace.timezone
  const router = useRouter()
  const params = useSearchParams()
  const initial = params.get("q") ?? ""
  const [q, setQ] = useState(initial)
  const [apps, setApps] = useState<AppId[]>([])
  const [data, setData] = useState<{ q: string; took: number; results: Result[] } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const term = q.trim()
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      if (!term) {
        setData(null)
        return
      }
      setLoading(true)
      const url = new URL("/api/search", window.location.origin)
      url.searchParams.set("workspace", workspace.slug)
      url.searchParams.set("q", term)
      for (const a of apps) url.searchParams.append("app", a)
      try {
        const res = await fetch(url, { signal: controller.signal })
        const json = (await res.json()) as { took: number; results: Result[] }
        // Dates arrive as instants; the screen reads them on the workspace’s clock.
        const tz = zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
        const results = json.results.map((r) => ({ ...r, date: wallClock(r.date, tz) }))
        setData({ q: term, took: json.took, results })
        setSelected(json.results[0]?.id ?? null)
      } catch {
        // Aborted by the next keystroke.
      } finally {
        setLoading(false)
      }
    }, 180)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [q, apps, workspace.slug, zone])

  const current = data?.results.find((r) => r.id === selected) ?? null
  const terms = q.trim().toLowerCase().split(/\s+/)

  return (
    <PageBody wide>
      <div className="flex flex-col gap-4">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            router.replace(`${base}/search?q=${encodeURIComponent(q)}`)
          }}
          className="flex h-12 items-center gap-3 rounded-xl border border-rule-strong bg-paper-raised px-4 shadow-[0_12px_30px_-20px_rgb(21_20_18/0.35)] focus-within:border-ink-3"
        >
          <SearchIcon className="size-4 shrink-0 text-ink-3" strokeWidth={2} />
          <label htmlFor="search" className="sr-only">
            Search everything you can open
          </label>
          <input
            id="search"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search Slack, email, docs, tickets and meetings…"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-3"
          />
          {loading ? (
            <span className="size-3.5 animate-spin rounded-full border-2 border-rule-strong border-t-ink" />
          ) : null}
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {APPS.map((a) => {
            const on = apps.includes(a)
            return (
              <button
                key={a}
                type="button"
                aria-pressed={on}
                onClick={() => setApps((list) => (on ? list.filter((x) => x !== a) : [...list, a]))}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors",
                  on
                    ? "border-ink bg-ink text-paper"
                    : "border-rule-strong bg-paper-raised text-ink-2 hover:border-ink-3",
                )}
              >
                <AppIcon app={a} className="size-3.5" />
                {appName[a]}
              </button>
            )
          })}
        </div>
      </div>

      {!q.trim() ? (
        <div className="mt-16 text-center">
          <p className="font-serif text-[2rem] tracking-[-0.02em]">Search what you can open</p>
          <p className="mx-auto mt-2 max-w-[48ch] text-[13px] text-ink-3">
            Results are filtered inside the search by each tool’s own permissions. Try one:
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setQ(e)}
                className="h-8 rounded-full border border-rule-strong bg-paper-raised px-3 text-[13px] text-ink-2 hover:border-ink-3"
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      ) : data ? (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <p className="font-mono text-[11px] text-ink-3">
              {data.results.length} results you can open · {data.took} ms
            </p>
            {data.results.length === 0 ? (
              <div className="mt-6 rounded-lg border border-dashed border-rule-strong px-6 py-10 text-center">
                <p className="text-sm">Nothing you can open matches “{data.q}”.</p>
                <Link
                  href={`${base}/ask?q=${encodeURIComponent(data.q)}`}
                  className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium hover:text-signal"
                >
                  <MessageSquareTextIcon className="size-3.5" strokeWidth={1.75} />
                  Ask Luno instead
                </Link>
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.results.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(r.id)}
                      className={cn(
                        "w-full rounded-lg border bg-paper-raised px-4 py-3 text-left transition-colors",
                        selected === r.id
                          ? "border-ink-3 shadow-[inset_0_0_0_1px_var(--ink-3)]"
                          : "border-rule hover:border-rule-strong",
                      )}
                    >
                      <p className="flex items-center gap-2 font-mono text-[11px] text-ink-3">
                        <AppIcon app={r.app} className="size-3.5" />
                        <span className="truncate">{r.location}</span>
                        <span className="ml-auto shrink-0">{fmtDate(r.date)}</span>
                      </p>
                      <p className="mt-1.5 text-sm font-medium">
                        <Highlight text={r.title} terms={terms} />
                      </p>
                      <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-2">
                        <Highlight text={r.text} terms={terms} />
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {current ? (
            <aside className="h-fit overflow-hidden rounded-lg border border-rule bg-paper-raised lg:sticky lg:top-16">
              <div className="border-b border-rule px-5 py-4">
                <p className="flex items-center gap-2 font-mono text-[11px] text-ink-3">
                  <AppIcon app={current.app} className="size-3.5" />
                  {appName[current.app]} · {current.location}
                </p>
                <p className="mt-2 font-serif text-[1.5rem] leading-tight tracking-[-0.01em]">
                  {current.title}
                </p>
                <p className="mt-1 text-xs text-ink-3">
                  {current.author} · {fmtDate(current.date)}
                  {current.status ? ` · ${current.status}` : ""}
                </p>
              </div>
              <p className="px-5 py-4 text-[15px] leading-relaxed">
                <Highlight text={current.text} terms={terms} />
              </p>
              <div className="flex flex-wrap items-center gap-2 border-t border-rule px-5 py-3">
                <span className="inline-flex items-center gap-1.5 text-xs text-ink-3">
                  <LockIcon className="size-3" strokeWidth={2} />
                  {current.audience}
                </span>
                <span className="ml-auto flex gap-2">
                  <Link
                    href={`${base}/ask?q=${encodeURIComponent(`Tell me more about ${current.title}`)}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-xs hover:border-ink-3"
                  >
                    <MessageSquareTextIcon className="size-3.5" strokeWidth={1.75} />
                    Ask about this
                  </Link>
                  <a
                    href={current.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-medium text-paper hover:opacity-90"
                  >
                    Open in {appName[current.app]}
                    <ExternalLinkIcon className="size-3" strokeWidth={2} />
                  </a>
                </span>
              </div>
              {current.entities.length ? (
                <div className="flex flex-wrap gap-1.5 border-t border-rule px-5 py-3">
                  {current.entities.map((e) => (
                    <Pill key={e} tone="muted">
                      {e.replaceAll("-", " ")}
                    </Pill>
                  ))}
                </div>
              ) : null}
            </aside>
          ) : null}
        </div>
      ) : null}
    </PageBody>
  )
}
