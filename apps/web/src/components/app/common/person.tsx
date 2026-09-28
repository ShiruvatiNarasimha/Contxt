import type { Tone } from "@/components/marketing/demo-data"
import { cn } from "@/lib/utils"

const toneClass: Record<Tone, string> = {
  sand: "bg-tone-sand",
  sage: "bg-tone-sage",
  rose: "bg-tone-rose",
  slate: "bg-tone-slate",
  wheat: "bg-tone-wheat",
}

const sizeClass = {
  xs: "size-[18px] rounded-[4px] text-[8px]",
  sm: "size-5 rounded-[5px] text-[9px]",
  md: "size-7 rounded-md text-[10.5px]",
  lg: "size-9 rounded-md text-xs",
  xl: "size-14 rounded-lg text-lg",
}

export type AvatarPerson = { name: string; initials: string; tone: Tone; company?: string | null }

/** Initials on a muted tone. People from outside the company get a hairline ring. */
export function Avatar({
  person,
  size = "md",
  className,
}: {
  person: AvatarPerson
  size?: keyof typeof sizeClass
  className?: string
}) {
  return (
    <span
      aria-hidden
      title={person.name}
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-medium text-ink-2 select-none",
        toneClass[person.tone],
        sizeClass[size],
        person.company && "ring-1 ring-ink-3/40 ring-offset-1 ring-offset-paper-raised",
        className,
      )}
    >
      {person.initials}
    </span>
  )
}

export function AvatarStack({
  people,
  max = 4,
  size = "sm",
  className,
}: {
  people: AvatarPerson[]
  max?: number
  size?: keyof typeof sizeClass
  className?: string
}) {
  const shown = people.slice(0, max)
  const rest = people.length - shown.length
  return (
    <span className={cn("inline-flex items-center -space-x-1", className)}>
      {shown.map((p) => (
        <Avatar key={p.name} person={p} size={size} className="ring-2 ring-paper-raised" />
      ))}
      {rest > 0 ? (
        <span
          className={cn(
            "inline-flex shrink-0 items-center justify-center bg-paper-sunken font-mono text-ink-3 ring-2 ring-paper-raised",
            sizeClass[size],
          )}
        >
          +{rest}
        </span>
      ) : null}
    </span>
  )
}

/** Luno’s own mark: an italic serif “l” on ink. */
export function LunoMark({
  size = "md",
  className,
}: {
  size?: "xs" | "sm" | "md" | "lg"
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-ink font-serif text-paper italic select-none",
        size === "xs" && "size-[18px] rounded-[4px] text-[12px]",
        size === "sm" && "size-5 rounded-[5px] text-[13px]",
        size === "md" && "size-7 rounded-md text-[17px]",
        size === "lg" && "size-10 rounded-lg text-[24px]",
        className,
      )}
    >
      l
    </span>
  )
}
