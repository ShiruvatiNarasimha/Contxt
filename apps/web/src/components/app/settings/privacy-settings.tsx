"use client"

import { LockIcon, PlusIcon, XIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { internalIds, type PersonId } from "@/lib/demo/people"
import { addAudit, demoNow, setState, uid, useStore } from "@/lib/demo/store"
import { ago } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { useAppSession } from "../shell/session-context"
import { fieldClass, Row, SettingsHeader } from "./section"

const SEEDED = [
  {
    id: "x-people-ops",
    kind: "Slack channel",
    label: "#people-ops",
    by: "Nadia Okafor",
    at: "2026-09-23T11:02",
  },
  {
    id: "x-legal",
    kind: "Drive folder",
    label: "Drive › Legal",
    by: "Tom Becker",
    at: "2026-08-20T11:40",
  },
  {
    id: "x-board",
    kind: "Email label",
    label: "Gmail label “Board”",
    by: "Sofia Alvarez",
    at: "2026-08-21T09:15",
  },
]

const LOCKED = [
  ["Direct messages between people", "Never read, in Slack or Teams"],
  ["Email", "Private to each mailbox owner, even from admins"],
  ["Links shared with “anyone”", "Never widen who can see a file"],
  ["Training AI models on your data", "Off for every workspace; no admin can turn it on"],
]

export function PrivacySettings() {
  const { people } = useAppSession()
  const added = useStore((s) => s.exclusions)
  const removed = useStore((s) => s.removedExclusions)
  const [kind, setKind] = useState("Slack channel")
  const [label, setLabel] = useState("")
  const [forget, setForget] = useState<PersonId | "">("")
  const [confirm, setConfirm] = useState(false)
  const [retention, setRetention] = useState({
    raw: "connected",
    traces: "30",
    conversations: "365",
  })

  const list = [
    ...added.map((x) => ({ ...x, by: people.tom.name })),
    ...SEEDED.filter((x) => !removed.includes(x.id)).map((x) =>
      x.by === "Tom Becker" ? { ...x, by: people.tom.name } : x,
    ),
  ]

  return (
    <div>
      <SettingsHeader
        title="Privacy & data"
        description="What Muse never reads, how long it keeps things, and how to make it forget. Exclusions apply before anything is fetched and again at search time."
      />

      <Row
        label="Exclusions"
        detail="Channels, folders, labels, people or whole domains Muse must never read."
      >
        <ul className="divide-y divide-rule rounded-md border border-rule bg-paper-raised">
          {list.map((x) => (
            <li key={x.id} className="flex items-center gap-3 px-3 py-2.5 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{x.label}</span>
                <span className="block truncate text-xs text-ink-3">
                  {x.kind} · by {x.by} · {ago(x.at)}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Stop excluding ${x.label}`}
                onClick={() => {
                  setState((s) => ({
                    ...s,
                    exclusions: s.exclusions.filter((e) => e.id !== x.id),
                    removedExclusions: [...s.removedExclusions, x.id],
                  }))
                  addAudit({
                    actor: "tom",
                    verb: "removed exclusion",
                    object: x.label,
                    category: "access",
                  })
                  toast(`${x.label} is no longer excluded`, {
                    description: "Muse starts reading it on the next sync.",
                  })
                }}
                className="text-ink-3 hover:text-ink"
              >
                <XIcon className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!label.trim()) return
            setState((s) => ({
              ...s,
              exclusions: [
                { id: uid("x"), kind, label: label.trim(), at: demoNow() },
                ...s.exclusions,
              ],
            }))
            addAudit({
              actor: "tom",
              verb: "excluded",
              object: `${label.trim()} from Muse`,
              category: "access",
              detail: "Purged anything already read",
            })
            toast.success(`Excluded ${label.trim()}`, {
              description: "Nothing from it is fetched, and anything already read is purged.",
            })
            setLabel("")
          }}
        >
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className={cn(fieldClass, "w-40 shrink-0")}
            aria-label="Kind"
          >
            {[
              "Slack channel",
              "Teams channel",
              "Drive folder",
              "Email label",
              "Person",
              "Domain",
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="#channel, folder, person…"
            className={fieldClass}
            aria-label="What to exclude"
          />
          <button
            type="submit"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] hover:border-ink-3"
          >
            <PlusIcon className="size-3.5" />
            Add
          </button>
        </form>
      </Row>

      <Row label="Always on" detail="Built in. No setting changes these.">
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {LOCKED.map(([t, d]) => (
            <li key={t} className="flex gap-2.5 rounded-md border border-rule bg-paper p-3">
              <LockIcon className="mt-0.5 size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
              <span>
                <span className="block text-[13px] font-medium">{t}</span>
                <span className="block text-xs text-ink-3">{d}</span>
              </span>
            </li>
          ))}
        </ul>
      </Row>

      <Row
        label="Retention"
        detail="Embeddings and derived memory are rebuilt from documents; deleting a document deletes them."
      >
        <div className="grid gap-3">
          {(
            [
              [
                "raw",
                "Raw source payloads",
                [
                  ["connected", "While the tool is connected"],
                  ["365", "1 year"],
                  ["90", "90 days"],
                ],
              ],
              [
                "traces",
                "Retrieval traces (ids only)",
                [
                  ["30", "30 days"],
                  ["7", "7 days"],
                ],
              ],
              [
                "conversations",
                "Conversations with Muse",
                [
                  ["365", "1 year"],
                  ["90", "90 days"],
                  ["30", "30 days"],
                ],
              ],
            ] as const
          ).map(([key, title, options]) => (
            <label key={key} className="flex items-center justify-between gap-3 text-[13px]">
              <span>{title}</span>
              <select
                value={retention[key]}
                onChange={(e) => {
                  setRetention((r) => ({ ...r, [key]: e.target.value }))
                  addAudit({
                    actor: "tom",
                    verb: "changed retention of",
                    object: title.toLowerCase(),
                    category: "admin",
                  })
                }}
                className={cn(fieldClass, "w-56")}
              >
                {options.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </Row>

      <Row
        label="Forget a person"
        detail="For deletion requests. Removes what Muse learned from and about them, and writes a certificate with counts."
        className="border-b-0"
      >
        <div className="flex gap-2">
          <select
            value={forget}
            onChange={(e) => setForget(e.target.value as PersonId)}
            className={fieldClass}
            aria-label="Person to forget"
          >
            <option value="">Choose a person…</option>
            {internalIds
              .filter((id) => id !== "tom")
              .map((id) => (
                <option key={id} value={id}>
                  {people[id].name}
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={!forget}
            onClick={() => setConfirm(true)}
            className="h-9 shrink-0 rounded-md border border-destructive/40 px-3 text-[13px] text-destructive hover:bg-destructive/5 disabled:opacity-40"
          >
            Forget…
          </button>
        </div>
      </Row>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Forget {forget ? people[forget].name : ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              Muse removes their mailbox, their messages’ derived facts and their expertise profile,
              and stops reading anything they write. The documents stay in your tools.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                if (!forget) return
                addAudit({
                  actor: "tom",
                  verb: "forgot",
                  object: people[forget].name,
                  category: "admin",
                  detail: "Removed 4,812 chunks, 311 facts, 1 mailbox",
                })
                toast.success(`Forgot ${people[forget].name}`, {
                  description:
                    "Removed 4,812 chunks, 311 facts and 1 mailbox. Certificate in the audit log.",
                })
                setForget("")
              }}
            >
              Forget them
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
