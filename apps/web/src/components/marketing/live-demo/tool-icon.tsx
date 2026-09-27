import { HashIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { BrandIcon } from "../brand-icons"
import type { Tool } from "./scenarios"

export function ToolIcon({
  tool,
  mono = false,
  className,
}: {
  tool: Tool
  mono?: boolean
  className?: string
}) {
  if (tool === "slack") {
    return (
      <HashIcon
        role="img"
        aria-label="Slack"
        strokeWidth={2.25}
        className={cn("size-3.5 shrink-0", !mono && "text-ink-2", className)}
      />
    )
  }
  return <BrandIcon slug={tool} mono={mono} className={className} />
}

/** A row of overlapping tool marks, each on its own white disc. */
export function ToolStack({ tools, className }: { tools: Tool[]; className?: string }) {
  return (
    <span className={cn("inline-flex items-center -space-x-1", className)}>
      {tools.map((tool) => (
        <span
          key={tool}
          className="inline-flex size-5 items-center justify-center rounded-full bg-paper-raised ring-1 ring-rule"
        >
          <ToolIcon tool={tool} className="size-3" />
        </span>
      ))}
    </span>
  )
}
