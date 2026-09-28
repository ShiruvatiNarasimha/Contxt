import { PauseIcon, PlayIcon, WebhookIcon } from "lucide-react"
import type { ReactNode } from "react"

import { BrandIcon, SlackMark, type BrandSlug } from "./brand-icons"
import { Container } from "./primitives"

type Source = { name: string; reads: string; mark: ReactNode }

const brand = (slug: BrandSlug) => <BrandIcon slug={slug} aria-hidden className="size-[18px]" />

// Keep in step with the FAQ’s list of connectors.
const sources: Source[] = [
  {
    name: "Slack",
    reads: "Channels and threads",
    mark: <SlackMark aria-hidden className="size-[18px]" />,
  },
  { name: "Gmail", reads: "Email threads", mark: brand("gmail") },
  { name: "Google Drive", reads: "Docs, Sheets and Slides", mark: brand("googledrive") },
  { name: "Google Calendar", reads: "Meetings and attendees", mark: brand("googlecalendar") },
  { name: "Notion", reads: "Pages and wikis", mark: brand("notion") },
  { name: "Linear", reads: "Issues and projects", mark: brand("linear") },
  { name: "GitHub", reads: "Pull requests and issues", mark: brand("github") },
  { name: "Jira", reads: "Tickets and sprints", mark: brand("jira") },
  { name: "HubSpot", reads: "Deals and notes", mark: brand("hubspot") },
  {
    name: "Your own tools",
    reads: "Anything with an API",
    mark: <WebhookIcon aria-hidden className="size-[18px] text-ink-2" strokeWidth={1.75} />,
  },
]

function Items() {
  return sources.map((source) => (
    <li key={source.name} className="flex shrink-0 items-center gap-3 pr-10 sm:pr-14">
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-rule bg-paper-raised shadow-[0_1px_2px_rgb(21_20_18/0.06),0_4px_10px_-6px_rgb(21_20_18/0.2)]">
        {source.mark}
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-medium whitespace-nowrap text-ink">
          {source.name}
        </span>
        <span className="block text-xs whitespace-nowrap text-ink-3">{source.reads}</span>
      </span>
    </li>
  ))
}

/**
 * The tools Luno reads from, on a slow endless loop. Pure CSS: two identical lists
 * slide left by exactly one list’s width, so the seam never shows. Hovering pauses it,
 * the toggle stops it for keyboard users, and with reduced motion it’s a still, wrapped
 * row. Screen readers get the list once; the copy that closes the loop is hidden.
 */
export function SourcesLine() {
  return (
    <section aria-label="Tools Luno reads from" className="border-y border-rule bg-paper-raised">
      <Container className="grid grid-cols-12 items-center gap-x-4 gap-y-5 py-7 sm:gap-x-8">
        <div className="col-span-12 lg:col-span-3">
          <p className="font-mono text-xs tracking-[0.08em] text-ink-3 uppercase">Reads from</p>
          <p className="mt-2 max-w-[22ch] font-serif text-[1.25rem] leading-snug tracking-[-0.01em]">
            The tools your team already works in.
          </p>
        </div>

        <div className="group/marquee col-span-12 flex min-w-0 items-center gap-2 lg:col-span-9">
          <div className="min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_7%,black_93%,transparent)] motion-reduce:[mask-image:none]">
            <div className="flex w-max animate-marquee py-1 group-hover/marquee:[animation-play-state:paused] group-has-[:checked]/marquee:[animation-play-state:paused] motion-reduce:w-auto motion-reduce:animate-none">
              <ul className="flex shrink-0 motion-reduce:shrink motion-reduce:flex-wrap motion-reduce:gap-y-5">
                <Items />
              </ul>
              <ul aria-hidden className="flex shrink-0 motion-reduce:hidden">
                <Items />
              </ul>
            </div>
          </div>
          <label className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-paper-sunken hover:text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-signal motion-reduce:hidden">
            <input
              type="checkbox"
              className="sr-only"
              aria-label="Pause the moving list of tools"
            />
            <PauseIcon
              aria-hidden
              className="size-3.5 group-has-[:checked]/marquee:hidden"
              strokeWidth={2}
            />
            <PlayIcon
              aria-hidden
              className="hidden size-3.5 group-has-[:checked]/marquee:block"
              strokeWidth={2}
            />
          </label>
        </div>
      </Container>
    </section>
  )
}
