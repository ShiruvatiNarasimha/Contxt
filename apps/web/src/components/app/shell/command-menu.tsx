"use client"

import {
  CornerDownLeftIcon,
  MessageSquareIcon,
  MoonIcon,
  PlugIcon,
  SearchIcon,
  UserPlusIcon,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { entities } from "@/lib/demo/knowledge"
import { connectors } from "@/lib/demo/providers"
import { useRecentConversations } from "@/lib/answers/recent"
import { setState } from "@/lib/demo/store"

import { ConnectorLogo } from "../common/logos"
import { LunoMark } from "../common/person"
import { knowledgeNav, primaryNav, workspaceNav } from "./nav"
import { useAppSession } from "./session-context"

const SUGGESTED = [
  "Why did Atlas slip to Oct 14?",
  "Prep me for the Acme renewal call",
  "What does Pellam need before rollout?",
  "What should I focus on today?",
]

export function CommandMenu() {
  const session = useAppSession()
  const { base } = session
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const conversations = useRecentConversations(session.conversations)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault()
        router.push(`${base}/ask`)
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener("keydown", onKey)
    window.addEventListener("luno:command", onOpen)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("luno:command", onOpen)
    }
  }, [router, base])

  const go = (href: string) => {
    setOpen(false)
    setQuery("")
    router.push(href)
  }

  const askHref = (q: string) => `${base}/ask?q=${encodeURIComponent(q)}`

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-[18%] translate-y-0 overflow-hidden border-rule bg-paper-raised p-0 sm:max-w-[600px]"
      >
        <DialogTitle className="sr-only">Search or ask</DialogTitle>
        <DialogDescription className="sr-only">
          Jump to a page, an entity or a conversation, or ask Luno.
        </DialogDescription>
        <Command className="bg-transparent [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-ink-3 [&_[cmdk-group-heading]]:uppercase">
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Search, jump to a page, or ask Luno…"
            className="h-12 text-[15px]"
          />
          <CommandList className="max-h-[420px]">
            {!query.trim() ? (
              <>
                <CommandGroup heading="Ask Luno">
                  {SUGGESTED.map((q) => (
                    <CommandItem
                      key={q}
                      value={`ask ${q}`}
                      onSelect={() => go(askHref(q))}
                      className="gap-3"
                    >
                      <LunoMark size="xs" />
                      {q}
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
              </>
            ) : null}
            <CommandGroup heading="Go to">
              {[...primaryNav, ...knowledgeNav, ...workspaceNav].map((item) => (
                <CommandItem
                  key={item.href}
                  value={`go ${item.label}`}
                  onSelect={() => go(`${base}${item.href}`)}
                  className="gap-3"
                >
                  <item.icon className="size-4 text-ink-3" strokeWidth={1.75} />
                  {item.label}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading="Projects & customers">
              {entities.map((e) => (
                <CommandItem
                  key={e.id}
                  value={`entity ${e.name} ${e.aliases.join(" ")}`}
                  onSelect={() => go(`${base}/knowledge/${e.id}`)}
                  className="gap-3"
                >
                  <span className="inline-flex size-4 items-center justify-center rounded-[3px] bg-paper-sunken font-mono text-[9px] text-ink-3 uppercase">
                    {e.kind.charAt(0)}
                  </span>
                  <span className="flex-1">{e.name}</span>
                  <span className="text-xs text-ink-3">{e.status}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            {conversations.length ? (
              <CommandGroup heading="Recent conversations">
                {conversations.slice(0, 5).map((c) => (
                  <CommandItem
                    key={c.id}
                    value={`conversation ${c.title}`}
                    onSelect={() => go(`${base}/ask/${c.id}`)}
                    className="gap-3"
                  >
                    <MessageSquareIcon className="size-4 text-ink-3" strokeWidth={1.75} />
                    <span className="truncate">{c.title}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            <CommandGroup heading="Tools">
              {connectors.slice(0, 7).map((c) => (
                <CommandItem
                  key={c.id}
                  value={`tool ${c.name}`}
                  onSelect={() => go(`${base}/connections/${c.id}`)}
                  className="gap-3"
                >
                  <ConnectorLogo id={c.id} className="size-4" />
                  {c.name}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading="Do">
              <CommandItem
                value="do connect a tool"
                onSelect={() => go(`${base}/connections`)}
                className="gap-3"
              >
                <PlugIcon className="size-4 text-ink-3" strokeWidth={1.75} />
                Connect a tool
              </CommandItem>
              <CommandItem
                value="do invite people teammates"
                onSelect={() => go(`${base}/settings/members`)}
                className="gap-3"
              >
                <UserPlusIcon className="size-4 text-ink-3" strokeWidth={1.75} />
                Invite people
              </CommandItem>
              <CommandItem
                value="do toggle dark mode theme"
                onSelect={() => {
                  setState((s) => ({ ...s, theme: s.theme === "dark" ? "light" : "dark" }))
                  setOpen(false)
                }}
                className="gap-3"
              >
                <MoonIcon className="size-4 text-ink-3" strokeWidth={1.75} />
                Switch light and dark
              </CommandItem>
            </CommandGroup>
            {query.trim() ? (
              // Last, so a matching page or command wins Enter; asking is the fallback.
              <CommandGroup heading="Ask Luno" forceMount>
                <CommandItem
                  value={`ask ${query}`}
                  forceMount
                  onSelect={() => go(askHref(query.trim()))}
                  className="gap-3 py-2.5"
                >
                  <LunoMark size="sm" />
                  <span className="flex-1 truncate">
                    Ask “<span className="font-medium">{query.trim()}</span>”
                  </span>
                  <CornerDownLeftIcon className="size-3.5 text-ink-3" />
                </CommandItem>
                <CommandItem
                  value={`search ${query}`}
                  forceMount
                  onSelect={() => go(`${base}/search?q=${encodeURIComponent(query.trim())}`)}
                  className="gap-3 py-2.5"
                >
                  <SearchIcon className="size-4 text-ink-3" strokeWidth={1.75} />
                  <span className="flex-1 truncate">
                    Search everything you can open for “
                    <span className="font-medium">{query.trim()}</span>”
                  </span>
                </CommandItem>
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
