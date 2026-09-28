"use client"

import { DownloadIcon, ExternalLinkIcon } from "lucide-react"
import { toast } from "sonner"

import { MEMBER_COUNT } from "@/lib/demo/people"
import { summarize } from "@/lib/demo/insights"

import { Meter } from "../charts/charts"
import { Pill } from "../common/page"
import { Row, SettingsHeader } from "./section"

const INVOICES = [
  { id: "INV-2026-009", date: "Sep 1, 2026", amount: "$3,720.00", status: "Paid" },
  { id: "INV-2026-008", date: "Aug 1, 2026", amount: "$3,660.00", status: "Paid" },
  { id: "INV-2026-007", date: "Jul 1, 2026", amount: "$3,540.00", status: "Paid" },
]

export function BillingSettings() {
  const month = summarize(30)
  return (
    <div>
      <SettingsHeader
        title="Plan & billing"
        description="Seats are counted from people who asked Luno at least once in the month."
        actions={
          <button
            type="button"
            onClick={() =>
              toast("Opening the billing portal", {
                description: "In the product this hands you to Stripe’s customer portal.",
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
          >
            Manage billing
            <ExternalLinkIcon className="size-3.5" strokeWidth={1.75} />
          </button>
        }
      />
      <Row label="Plan">
        <div className="rounded-lg border border-rule bg-paper-raised p-4">
          <div className="flex items-center justify-between">
            <p className="font-serif text-[1.5rem] leading-tight">Business</p>
            <Pill tone="ok">Annual</Pill>
          </div>
          <p className="mt-1 text-[13px] text-ink-2">
            SSO and SCIM, audit log export, action policies, US or EU data residency.
          </p>
          <p className="mt-3 font-mono text-[11px] text-ink-3">
            Renews Jan 1, 2027 · next invoice Oct 1
          </p>
        </div>
      </Row>
      <Row label="This month">
        <div className="space-y-4">
          {[
            {
              label: "Active seats",
              value: 118,
              max: MEMBER_COUNT,
              text: `118 of ${MEMBER_COUNT} people`,
            },
            {
              label: "Questions answered",
              value: month.questions,
              max: 6000,
              text: `${month.questions.toLocaleString("en-US")} · no limit`,
            },
            { label: "Actions run", value: 212, max: 1000, text: "212 · no limit" },
          ].map((m) => (
            <div key={m.label}>
              <div className="mb-1.5 flex justify-between text-[13px]">
                <span>{m.label}</span>
                <span className="font-mono text-[11px] text-ink-3">{m.text}</span>
              </div>
              <Meter value={m.value} max={m.max} label={m.label} />
            </div>
          ))}
        </div>
      </Row>
      <Row label="Invoices" className="border-b-0">
        <ul className="divide-y divide-rule rounded-md border border-rule bg-paper-raised">
          {INVOICES.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-3 py-2.5 text-[13px]">
              <span className="font-mono text-[12px] text-ink-2">{i.id}</span>
              <span className="text-ink-3">{i.date}</span>
              <span className="ml-auto tabular-nums">{i.amount}</span>
              <Pill tone="ok">{i.status}</Pill>
              <button
                type="button"
                aria-label={`Download ${i.id}`}
                onClick={() =>
                  toast(`${i.id}.pdf`, { description: "Downloads from Stripe in the product." })
                }
                className="text-ink-3 hover:text-ink"
              >
                <DownloadIcon className="size-3.5" strokeWidth={1.75} />
              </button>
            </li>
          ))}
        </ul>
      </Row>
    </div>
  )
}
