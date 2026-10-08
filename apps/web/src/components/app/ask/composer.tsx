"use client"

import {
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  EyeIcon,
  HashIcon,
  LockIcon,
  SquareIcon,
} from "lucide-react"
import { useRef } from "react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { AskChoices } from "@/lib/answers/types"
import { avatarFor } from "@/lib/people"
import { cn } from "@/lib/utils"

import { TeamsMark } from "../common/logos"
import { Avatar } from "../common/person"
import { useAppSession, useIsAdmin } from "../shell/session-context"

export function Composer({
  value,
  onChange,
  onSubmit,
  onStop,
  streaming,
  audience,
  onAudience,
  viewAs,
  onViewAs,
  choices,
  large = false,
  autoFocus = false,
}: {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  onStop: () => void
  streaming: boolean
  audience: string
  onAudience: (a: string) => void
  viewAs: string | null
  onViewAs: (p: string | null) => void
  choices: AskChoices
  large?: boolean
  autoFocus?: boolean
}) {
  const { workspace, user } = useAppSession()
  const isAdmin = useIsAdmin()
  const ref = useRef<HTMLTextAreaElement>(null)
  const previewed = viewAs ? (choices.people.find((p) => p.id === viewAs) ?? null) : null
  const first = (name: string) => name.split(" ")[0]
  const channels = choices.audiences.filter((a) => a.kind === "channel")
  const current = choices.audiences.find((a) => a.id === audience)
  const surface = audience === "dm" ? "web" : (current?.surface ?? "slack")

  const resize = (el: HTMLTextAreaElement) => {
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }

  const audienceLabel = audience === "dm" ? "Only you" : (current?.label ?? "A channel")

  // After choosing who reads (or who to preview as), the next thing is the question.
  const backToQuestion = (e: Event) => {
    e.preventDefault()
    ref.current?.focus()
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!streaming && value.trim()) onSubmit()
      }}
      className={cn(
        "rounded-xl border border-rule-strong bg-paper-raised shadow-[0_1px_2px_rgb(21_20_18/0.04),0_12px_32px_-18px_rgb(21_20_18/0.25)] transition-colors focus-within:border-ink-3",
        large && "shadow-[0_1px_2px_rgb(21_20_18/0.04),0_24px_60px_-30px_rgb(21_20_18/0.35)]",
      )}
    >
      <label htmlFor="ask-input" className="sr-only">
        Ask Luno
      </label>
      <textarea
        id="ask-input"
        ref={ref}
        rows={large ? 2 : 1}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          resize(e.target)
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (!streaming && value.trim()) {
              onSubmit()
              if (ref.current) ref.current.style.height = "auto"
            }
          }
        }}
        placeholder={
          previewed ? `Ask as ${first(previewed.name)}…` : `Ask anything about ${workspace.name}…`
        }
        className={cn(
          "block w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink-3",
          large && "min-h-[72px] text-base",
        )}
      />
      <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
        <div className="flex min-w-0 items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 text-xs transition-colors",
                  audience === "dm"
                    ? "text-ink-2 hover:bg-paper-sunken hover:text-ink"
                    : "bg-signal-soft text-signal hover:bg-signal-soft",
                )}
              >
                {audience === "dm" ? (
                  <LockIcon className="size-3 shrink-0" strokeWidth={2} />
                ) : surface === "teams" ? (
                  <TeamsMark className="size-3 shrink-0" />
                ) : (
                  <HashIcon className="size-3 shrink-0" strokeWidth={2.25} />
                )}
                <span className="truncate">
                  {audience === "dm" ? audienceLabel : audienceLabel.replace(/^#/, "")}
                </span>
                <ChevronDownIcon className="size-3 shrink-0 text-ink-3" strokeWidth={2} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-80" onCloseAutoFocus={backToQuestion}>
              <DropdownMenuLabel className="text-xs leading-relaxed font-normal text-ink-3">
                Who will read the answer. Luno uses only what every reader can open.
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <AudienceItem
                selected={audience === "dm"}
                onSelect={() => onAudience("dm")}
                icon={<LockIcon className="size-3.5" strokeWidth={2} />}
                title="Only you"
                detail={
                  previewed
                    ? `A private answer for ${first(previewed.name)}`
                    : "A private answer, from everything you can open"
                }
              />
              {channels.map((a) => (
                <AudienceItem
                  key={a.id}
                  disabled={Boolean(previewed)}
                  selected={audience === a.id}
                  onSelect={() => onAudience(a.id)}
                  icon={
                    a.surface === "teams" ? (
                      <TeamsMark className="size-3.5" />
                    ) : (
                      <HashIcon className="size-3.5" strokeWidth={2.25} />
                    )
                  }
                  title={a.label.replace(/^#/, "")}
                  detail={
                    previewed
                      ? "Previews answer privately"
                      : `${a.members} ${a.members === 1 ? "person" : "people"}${a.external ? `, ${a.external} from outside` : ""}`
                  }
                />
              ))}
              {!channels.length ? (
                <p className="px-2 py-1.5 text-[11px] leading-relaxed text-ink-3">
                  Channels you’re in show up here once a chat tool is connected.
                </p>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>

          {isAdmin && choices.people.length ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 text-xs transition-colors hover:bg-paper-sunken",
                    viewAs
                      ? "bg-signal-soft text-signal hover:bg-signal-soft"
                      : "text-ink-2 hover:text-ink",
                  )}
                >
                  <EyeIcon className="size-3 shrink-0" strokeWidth={2} />
                  <span className="truncate">
                    {previewed ? `As ${first(previewed.name)}` : "As you"}
                  </span>
                  <ChevronDownIcon className="size-3 shrink-0 opacity-60" strokeWidth={2} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-[60vh] w-80 overflow-y-auto"
                onCloseAutoFocus={backToQuestion}
              >
                <DropdownMenuLabel className="text-xs leading-relaxed font-normal text-ink-3">
                  Preview Luno as someone else, to check what their access allows. You never see
                  more than you can open yourself, and nothing is sent to them.
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onViewAs(null)} className="gap-2.5 py-2">
                  <Avatar person={avatarFor(user)} size="sm" />
                  <span className="grid flex-1 leading-tight">
                    <span className="text-[13px]">You</span>
                    <span className="text-[11px] text-ink-3">{user.email}</span>
                  </span>
                  {viewAs === null ? <CheckIcon className="size-4" /> : null}
                </DropdownMenuItem>
                {choices.people.map((person) => (
                  <DropdownMenuItem
                    key={person.id}
                    onSelect={() => onViewAs(person.id)}
                    className="gap-2.5 py-2"
                  >
                    <Avatar person={person} size="sm" />
                    <span className="grid flex-1 leading-tight">
                      <span className="text-[13px]">{person.name}</span>
                      <span className="text-[11px] text-ink-3">
                        {[person.title, person.company].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {viewAs === person.id ? <CheckIcon className="size-4" /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden font-mono text-[10px] text-ink-3 sm:inline">
            {streaming ? "Esc to stop" : "↵ to send"}
          </span>
          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop the answer"
              className="inline-flex size-8 items-center justify-center rounded-lg bg-ink text-paper transition-opacity hover:opacity-90"
            >
              <SquareIcon className="size-3 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              aria-label="Send"
              disabled={!value.trim()}
              className="inline-flex size-8 items-center justify-center rounded-lg bg-ink text-paper transition-[opacity,transform] hover:opacity-90 active:scale-95 disabled:bg-paper-sunken disabled:text-ink-3"
            >
              <ArrowUpIcon className="size-4" strokeWidth={2.25} />
            </button>
          )}
        </div>
      </div>
    </form>
  )
}

function AudienceItem({
  selected,
  onSelect,
  icon,
  title,
  detail,
  disabled = false,
}: {
  selected: boolean
  onSelect: () => void
  icon: React.ReactNode
  title: string
  detail: string
  disabled?: boolean
}) {
  return (
    <DropdownMenuItem disabled={disabled} onSelect={onSelect} className="items-start gap-2.5 py-2">
      <span className="mt-0.5 text-ink-3">{icon}</span>
      <span className="grid flex-1 leading-tight">
        <span className="text-[13px]">{title}</span>
        <span className="text-[11px] text-ink-3">{detail}</span>
      </span>
      {selected ? <CheckIcon className="mt-0.5 size-4" /> : null}
    </DropdownMenuItem>
  )
}
