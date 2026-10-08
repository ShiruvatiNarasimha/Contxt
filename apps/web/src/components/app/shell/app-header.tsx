"use client"

import { BellIcon, SearchIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { useRecentConversations } from "@/lib/answers/recent"
import { useLiveConversations } from "@/lib/answers/store"
import { entityById } from "@/lib/demo/knowledge"
import { connectorById, type ConnectorId } from "@/lib/demo/providers"
import { setState, useStore } from "@/lib/demo/store"
import { ago } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { Kbd } from "../common/page"
import { SECTION_TITLES } from "./nav"
import { useAppSession } from "./session-context"

export function openCommandMenu() {
  window.dispatchEvent(new CustomEvent("luno:command"))
}

export function AppHeader() {
  const session = useAppSession()
  const { base, workspace } = session
  const pathname = usePathname()
  const live = useLiveConversations()
  const conversations = useRecentConversations(session.conversations)
  const parts = pathname.slice(base.length).split("/").filter(Boolean)

  const crumbs: { label: string; href: string }[] = []
  let href = base
  parts.forEach((part, i) => {
    href += `/${part}`
    const parent = parts[i - 1]
    let label = SECTION_TITLES[part] ?? part
    if (parent === "knowledge") label = entityById[part]?.name ?? decodeURIComponent(part)
    if (parent === "connections") label = connectorById[part as ConnectorId]?.name ?? part
    if (parent === "ask") {
      label = live[part]?.title ?? conversations.find((c) => c.id === part)?.title ?? "Conversation"
    }
    crumbs.push({ label, href })
  })

  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b border-rule bg-background/90 px-3 backdrop-blur-sm sm:px-4">
      <SidebarTrigger className="-ml-1 size-8 text-ink-3 hover:text-ink [&_svg]:size-4" />
      <Separator orientation="vertical" className="mr-1 !h-4 bg-rule" />
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
          <li className="hidden shrink-0 sm:block">
            <Link
              href={base}
              className={cn(
                "text-ink-3 transition-colors hover:text-ink",
                crumbs.length === 0 && "text-ink",
              )}
            >
              {workspace.name}
            </Link>
          </li>
          {crumbs.map((c, i) => (
            <li key={c.href} className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden className="hidden text-ink-3 sm:inline">
                /
              </span>
              {i === crumbs.length - 1 ? (
                <span aria-current="page" className="truncate font-medium text-ink">
                  {c.label}
                </span>
              ) : (
                <Link
                  href={c.href}
                  className="truncate text-ink-3 transition-colors hover:text-ink"
                >
                  {c.label}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <button
        type="button"
        onClick={openCommandMenu}
        className="inline-flex h-8 items-center gap-2 rounded-md border border-rule bg-paper-raised pr-1.5 pl-2.5 text-[13px] text-ink-3 transition-colors hover:border-rule-strong hover:text-ink-2 sm:w-64"
      >
        <SearchIcon className="size-3.5" strokeWidth={2} />
        <span className="hidden flex-1 text-left sm:inline">Search or ask…</span>
        <span className="hidden gap-0.5 sm:flex">
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      <Notifications />
    </header>
  )
}

const NOTES = [
  {
    id: "n-actions",
    at: "2026-09-24T09:02",
    title: "3 follow-ups wait for your approval",
    detail: "A slide comment, a deal note and a reply to Pellam",
    href: "/actions",
    tone: "signal" as const,
  },
  {
    id: "n-trial",
    at: "2026-09-24T08:48",
    title: "Two sources disagree about the free trial",
    detail: "Pricing page says 14 days; the sales playbook says 30",
    href: "/conflicts",
    tone: "signal" as const,
  },
  {
    id: "n-blocked",
    at: "2026-09-24T07:58",
    title: "Blocked an instruction hidden in an email",
    detail: "An email to Marcus tried to direct Luno. Nothing was sent.",
    href: "/actions",
    tone: "muted" as const,
  },
  {
    id: "n-dpa",
    at: "2026-09-24T06:00",
    title: "A verified answer expires in 3 days",
    detail: "“Where’s our current DPA?” · owner Hannah Schmidt",
    href: "/verified",
    tone: "muted" as const,
  },
  {
    id: "n-teams",
    at: "2026-09-08T12:40",
    title: "Microsoft Teams finished its first sync",
    detail: "4 teams, 2 shared channels, 1,795 meeting transcripts",
    href: "/connections/teams",
    tone: "muted" as const,
  },
]

function Notifications() {
  const { base } = useAppSession()
  const read = useStore((s) => s.read)
  const unread = NOTES.filter((n) => !read.includes(n.id)).length

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
          className="relative inline-flex size-8 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-paper-sunken hover:text-ink"
        >
          <BellIcon className="size-4" strokeWidth={1.75} />
          {unread ? (
            <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-signal ring-2 ring-background" />
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] border-rule bg-paper-raised p-0">
        <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
          <p className="text-[13px] font-semibold">Notifications</p>
          <button
            type="button"
            onClick={() => setState((s) => ({ ...s, read: NOTES.map((n) => n.id) }))}
            className="text-xs text-ink-3 hover:text-ink"
          >
            Mark all read
          </button>
        </div>
        <ul className="max-h-[420px] divide-y divide-rule overflow-y-auto">
          {NOTES.map((n) => {
            const isUnread = !read.includes(n.id)
            return (
              <li key={n.id}>
                <Link
                  href={`${base}${n.href}`}
                  onClick={() => setState((s) => ({ ...s, read: [...new Set([...s.read, n.id])] }))}
                  className="flex gap-3 px-4 py-3 transition-colors hover:bg-paper-sunken"
                >
                  <span
                    className={cn(
                      "mt-1.5 size-1.5 shrink-0 rounded-full",
                      isUnread ? (n.tone === "signal" ? "bg-signal" : "bg-ink") : "bg-transparent",
                    )}
                  />
                  <span className="min-w-0">
                    <span
                      className={cn(
                        "block text-[13px] leading-snug",
                        isUnread ? "font-medium text-ink" : "text-ink-2",
                      )}
                    >
                      {n.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-ink-3">{n.detail}</span>
                    <span className="mt-1 block font-mono text-[10px] text-ink-3">{ago(n.at)}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
