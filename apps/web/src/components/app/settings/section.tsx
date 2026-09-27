import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/** A settings page heading, without PageBody’s padding (the settings layout owns it). */
export function SettingsHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-rule pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-serif text-[1.75rem] leading-tight tracking-[-0.015em]">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-[64ch] text-[13px] leading-relaxed text-ink-2">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 gap-2">{actions}</div> : null}
    </div>
  )
}

export function Row({
  label,
  detail,
  children,
  className,
}: {
  label: string
  detail?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "grid gap-3 border-b border-rule py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:gap-8",
        className,
      )}
    >
      <div>
        <p className="text-[13px] font-medium">{label}</p>
        {detail ? <p className="mt-1 text-xs leading-relaxed text-ink-3">{detail}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export const fieldClass =
  "h-9 w-full rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-3 focus-visible:border-ink"
