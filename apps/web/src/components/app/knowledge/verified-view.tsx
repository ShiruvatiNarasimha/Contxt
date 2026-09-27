"use client"

import { BadgeCheckIcon, RotateCwIcon } from "lucide-react"
import { toast } from "sonner"

import type { DocMeta } from "@/lib/demo/doc-meta"
import type { VerifiedAnswer } from "@/lib/demo/knowledge"
import { addAudit, demoNow, setState, useStore } from "@/lib/demo/store"
import { DEMO_TODAY, addDays, dayNumber, fmtDay } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { PageBody, PageHeader, Pill } from "../common/page"
import { Avatar } from "../common/person"
import { useAppSession } from "../shell/session-context"

export function VerifiedView({
  seeded,
  docs,
}: {
  seeded: VerifiedAnswer[]
  docs: Record<string, DocMeta>
}) {
  const { people } = useAppSession()
  const session = useStore((s) => s.verified)
  const renewed = useStore((s) => s.renewed)
  const rows: (VerifiedAnswer & { fresh?: boolean })[] = [
    ...session.map((v) => ({ ...v, served: 0, fresh: true })),
    ...seeded.filter((v) => !session.some((x) => x.id === v.id)),
  ].map((v) => {
    const renewal = renewed[v.id]
    return renewal ? { ...v, verified: renewal, expires: addDays(renewal, 90) } : v
  })

  const renew = (v: VerifiedAnswer) => {
    setState((s) => ({ ...s, renewed: { ...s.renewed, [v.id]: demoNow().slice(0, 10) } }))
    addAudit({
      actor: "tom",
      verb: "re-verified",
      object: `answer “${v.question}”`,
      category: "knowledge",
    })
    toast.success("Re-verified", {
      description: `Good for another 90 days, until ${fmtDay(addDays(DEMO_TODAY, 90))}.`,
    })
  }

  return (
    <PageBody>
      <PageHeader
        title="Verified answers"
        description="Answers a person has checked and put their name on. When someone asks a close match, Muse answers from here, says who verified it, and skips the search. Each one expires so it gets looked at again."
      />
      <ul className="mt-8 space-y-3">
        {rows.map((v) => {
          const left = dayNumber(v.expires) - dayNumber(DEMO_TODAY)
          const due = left <= 14
          return (
            <li
              key={v.id}
              className={cn(
                "rounded-lg border bg-paper-raised p-4",
                v.fresh ? "border-ok/40" : "border-rule",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-[15px] font-medium">
                    <BadgeCheckIcon className="size-4 shrink-0 text-ok" strokeWidth={1.75} />
                    {v.question}
                  </p>
                  <p className="mt-1.5 max-w-[70ch] text-[13px] leading-relaxed text-ink-2">
                    {v.answer}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {v.fresh ? <Pill tone="ok">New</Pill> : null}
                  <Pill tone={left < 0 ? "signal" : due ? "signal" : "neutral"}>
                    {left < 0
                      ? "Expired"
                      : due
                        ? `Re-check in ${left} d`
                        : `Until ${fmtDay(v.expires)}`}
                  </Pill>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-3 text-xs text-ink-3">
                <span className="inline-flex items-center gap-1.5">
                  <Avatar person={people[v.owner]} size="xs" />
                  {people[v.owner].name} · {fmtDay(v.verified)}
                </span>
                {v.sources.map((id) =>
                  docs[id] ? (
                    <a
                      key={id}
                      href={docs[id].url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 hover:text-ink"
                    >
                      <AppIcon app={docs[id].app} className="size-3" />
                      {docs[id].title}
                    </a>
                  ) : null,
                )}
                <span className="font-mono">served {v.served} times</span>
                {due && v.owner === "tom" ? (
                  <button
                    type="button"
                    onClick={() => renew(v)}
                    className="ml-auto inline-flex h-7 items-center gap-1.5 rounded-md bg-ink px-2.5 text-xs font-medium text-paper hover:opacity-90"
                  >
                    <RotateCwIcon className="size-3" strokeWidth={2} />
                    Re-verify
                  </button>
                ) : due ? (
                  <span className="ml-auto text-xs text-ink-3">
                    Reminder sent to {people[v.owner].name.split(" ")[0]}
                  </span>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
    </PageBody>
  )
}
