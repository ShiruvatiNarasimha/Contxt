"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

import { useAppSession } from "../shell/session-context"

const ITEMS = [
  { href: "", label: "General" },
  { href: "/members", label: "Members" },
  { href: "/access", label: "Access" },
  { href: "/privacy", label: "Privacy & data" },
  { href: "/policies", label: "Action policies" },
  { href: "/audit", label: "Audit log" },
  { href: "/api", label: "API & MCP" },
  { href: "/billing", label: "Plan & billing" },
]

export function SettingsNav() {
  const { base } = useAppSession()
  const pathname = usePathname()
  return (
    <nav aria-label="Settings" className="lg:sticky lg:top-16">
      <p className="mb-3 hidden font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase lg:block">
        Settings
      </p>
      <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
        {ITEMS.map((item) => {
          const href = `${base}/settings${item.href}`
          const active = pathname === href
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block rounded-md px-3 py-1.5 text-[13px] transition-colors",
                  active
                    ? "bg-paper-raised text-ink shadow-[inset_0_0_0_1px_var(--rule)]"
                    : "text-ink-2 hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
