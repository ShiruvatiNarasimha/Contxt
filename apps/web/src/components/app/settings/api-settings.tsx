"use client"

import { CheckIcon, CopyIcon, KeyRoundIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { addAudit, demoNow, setState, uid, useStore } from "@/lib/demo/store"
import { ago } from "@/lib/demo/time"

import { BrandIcon } from "@/components/marketing/brand-icons"
import { Pill } from "../common/page"
import { useAppSession } from "../shell/session-context"
import { fieldClass, Row, SettingsHeader } from "./section"

const TOOLS = [
  { name: "ask", detail: "A cited answer, with the connecting person’s permissions" },
  { name: "search", detail: "Documents they can open, ranked" },
  { name: "get_entity", detail: "Facts about a project, customer or person" },
  { name: "get_timeline", detail: "How something changed, with sources" },
]

const SEEDED_KEYS = [
  {
    id: "k1",
    name: "zapier-sync",
    prefix: "muse_live_7Hq2",
    created: "2026-06-03T10:00",
    by: "Felix Wagner",
    scopes: "read:answers",
    last: "2026-09-24T07:10",
  },
  {
    id: "k2",
    name: "warehouse-export",
    prefix: "muse_live_c91X",
    created: "2026-08-12T15:20",
    by: "Kenji Watanabe",
    scopes: "read:insights",
    last: "2026-09-23T23:00",
  },
]

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      aria-label="Copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
        } catch {
          // Clipboard may be blocked; still confirm.
        }
        setDone(true)
        window.setTimeout(() => setDone(false), 1500)
      }}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-ink-3 hover:bg-paper-sunken hover:text-ink"
    >
      {done ? (
        <CheckIcon className="size-3.5 text-ok" strokeWidth={2.5} />
      ) : (
        <CopyIcon className="size-3.5" strokeWidth={1.75} />
      )}
    </button>
  )
}

export function ApiSettings() {
  const { workspace, people } = useAppSession()
  const keys = useStore((s) => s.apiKeys)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [secret, setSecret] = useState<string | null>(null)
  const url = `https://mcp.muse.so/${workspace.slug}/mcp`
  const config = JSON.stringify({ mcpServers: { muse: { type: "http", url } } }, null, 2)

  const create = (e: React.FormEvent) => {
    e.preventDefault()
    const key = `muse_live_${Array.from({ length: 32 }, () => "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 56)]).join("")}`
    setState((s) => ({
      ...s,
      apiKeys: [
        {
          id: uid("key"),
          name: name.trim() || "untitled",
          prefix: key.slice(0, 14),
          created: demoNow(),
        },
        ...s.apiKeys,
      ],
    }))
    addAudit({
      actor: "tom",
      verb: "created",
      object: `API key “${name.trim() || "untitled"}”`,
      category: "security",
    })
    setSecret(key)
  }

  return (
    <div>
      <SettingsHeader
        title="API & MCP"
        description="Use Muse’s memory from Claude, ChatGPT, Cursor and your own tools. Every call goes through the same permission check as the web app."
      />

      <Row
        label="MCP server"
        detail="Streamable HTTP with OAuth 2.1. People sign in as themselves; Muse answers with their access and nobody else’s."
      >
        <div className="flex items-center gap-1 rounded-md border border-rule bg-paper-sunken pr-1 pl-3">
          <code className="min-w-0 flex-1 truncate py-2 font-mono text-[12px]">{url}</code>
          <Copy text={url} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(["claude", "cursor"] as const).map((b) => (
            <span
              key={b}
              className="inline-flex items-center gap-1.5 rounded-full border border-rule-strong px-2.5 py-1 text-xs"
            >
              <BrandIcon slug={b} className="size-3" mono={b === "cursor"} />
              {b === "claude" ? "Claude" : "Cursor"}
            </span>
          ))}
          <span className="inline-flex items-center rounded-full border border-rule-strong px-2.5 py-1 text-xs">
            ChatGPT
          </span>
          <span className="inline-flex items-center rounded-full border border-rule-strong px-2.5 py-1 text-xs">
            Any MCP client
          </span>
        </div>
        <div className="relative mt-3 rounded-md border border-rule bg-paper-sunken">
          <pre className="overflow-x-auto px-3 py-2.5 font-mono text-[11px] leading-relaxed text-ink-2">
            {config}
          </pre>
          <div className="absolute top-1.5 right-1.5">
            <Copy text={config} />
          </div>
        </div>
      </Row>

      <Row
        label="Tools it exposes"
        detail="Read tools only. Nothing over MCP can send, post or change anything."
      >
        <ul className="divide-y divide-rule rounded-md border border-rule bg-paper-raised">
          {TOOLS.map((t) => (
            <li key={t.name} className="flex items-center gap-3 px-3 py-2">
              <code className="w-28 shrink-0 font-mono text-[12px]">{t.name}</code>
              <span className="text-xs text-ink-2">{t.detail}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-3">
          Connected now: Claude Desktop ({people.leo.name}, 2 h ago), Cursor ({people.priya.name},
          yesterday).
        </p>
      </Row>

      <Row
        label="API keys"
        detail="For your own services. Shown once, stored as a hash, scoped, revocable and rate-limited per key."
        className="border-b-0"
      >
        <ul className="divide-y divide-rule rounded-md border border-rule bg-paper-raised">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center gap-3 px-3 py-2.5 text-[13px]">
              <KeyRoundIcon className="size-3.5 text-ink-3" strokeWidth={1.75} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{k.name}</span>
                <span className="block truncate font-mono text-[11px] text-ink-3">
                  {k.prefix}… · created {ago(k.created)} · never used
                </span>
              </span>
              <Pill tone="ok">New</Pill>
            </li>
          ))}
          {SEEDED_KEYS.map((k) => (
            <li key={k.id} className="flex items-center gap-3 px-3 py-2.5 text-[13px]">
              <KeyRoundIcon className="size-3.5 text-ink-3" strokeWidth={1.75} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{k.name}</span>
                <span className="block truncate font-mono text-[11px] text-ink-3">
                  {k.prefix}… · {k.scopes} · by {k.by} · last used {ago(k.last)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  addAudit({
                    actor: "tom",
                    verb: "revoked",
                    object: `API key “${k.name}”`,
                    category: "security",
                  })
                  toast(`Revoked “${k.name}”`, { description: "Requests with it now get 401." })
                }}
                className="text-xs text-ink-3 hover:text-destructive"
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] hover:border-ink-3"
        >
          <PlusIcon className="size-3.5" />
          Create a key
        </button>
      </Row>

      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) {
            setSecret(null)
            setName("")
          }
        }}
      >
        <DialogContent className="border-rule bg-paper-raised sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl font-normal">
              {secret ? "Copy your key now" : "Create an API key"}
            </DialogTitle>
            <DialogDescription>
              {secret
                ? "This is the only time it’s shown. Muse keeps a hash."
                : "Keys act as a service identity with read scopes."}
            </DialogDescription>
          </DialogHeader>
          {secret ? (
            <div className="flex items-center gap-1 rounded-md border border-rule bg-paper-sunken pr-1 pl-3">
              <code className="min-w-0 flex-1 truncate py-2 font-mono text-[12px]">{secret}</code>
              <Copy text={secret} />
            </div>
          ) : (
            <form onSubmit={create} className="grid gap-3">
              <label className="grid gap-1.5 text-[13px] font-medium">
                Name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. support-bot"
                  className={fieldClass}
                  autoFocus
                />
              </label>
              <button
                type="submit"
                className="h-9 rounded-md bg-ink text-[13px] font-medium text-paper hover:opacity-90"
              >
                Create key
              </button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
