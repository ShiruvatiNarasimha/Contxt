"use client"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { Kbd } from "../common/page"

const SHORTCUTS: [keys: string[], what: string][] = [
  [["⌘", "K"], "Search, jump anywhere, or ask"],
  [["⌘", "J"], "Ask Muse"],
  [["⌘", "B"], "Show or hide the sidebar"],
  [["⌘", "I"], "Show or hide Inside Muse (while asking)"],
  [["Enter"], "Send a question"],
  [["Shift", "Enter"], "New line"],
  [["Esc"], "Stop an answer that’s still writing"],
]

export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-rule bg-paper-raised sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal tracking-[-0.01em]">
            Keyboard shortcuts
          </DialogTitle>
          <DialogDescription className="text-ink-3">On Windows, use Ctrl for ⌘.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-rule rounded-md border border-rule">
          {SHORTCUTS.map(([keys, what]) => (
            <li
              key={what}
              className="flex items-center justify-between gap-4 px-3 py-2.5 text-[13px]"
            >
              <span className="text-ink-2">{what}</span>
              <span className="flex shrink-0 gap-1">
                {keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
