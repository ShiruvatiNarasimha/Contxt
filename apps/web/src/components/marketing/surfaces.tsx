import { HashIcon, SmartphoneIcon, TerminalIcon } from "lucide-react"
import type { ReactNode } from "react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { BrandIcon } from "./brand-icons"
import { MailApp } from "./demos/surfaces/mail-app"
import { PhoneApp } from "./demos/surfaces/phone-app"
import { SlackApp } from "./demos/surfaces/slack-app"
import { TerminalApp } from "./demos/surfaces/terminal-app"
import { Container, SectionLabel } from "./primitives"

const surfaces: {
  value: string
  label: string
  icon: ReactNode
  title: string
  body: string
  tryIt: string
  app: ReactNode
}[] = [
  {
    value: "slack",
    label: "Slack",
    icon: <HashIcon aria-hidden className="hidden size-3.5 sm:block" strokeWidth={2.25} />,
    title: "Mention it in any channel, or DM it.",
    body: "Luno answers in the thread, with sources. In shared channels it only uses what everyone present can already see.",
    tryIt: "Add it to the deal when Luno offers.",
    app: <SlackApp />,
  },
  {
    value: "email",
    label: "Email",
    icon: <BrandIcon slug="gmail" mono aria-hidden className="hidden size-3.5 sm:block" />,
    title: "Cc it, forward to it, or let it draft.",
    body: "Hand Luno a thread and an instruction. It logs, schedules and drafts, and its replies go to you, never over your head.",
    tryIt: "Undo the reminder it sets.",
    app: <MailApp />,
  },
  {
    value: "text",
    label: "Text",
    icon: <SmartphoneIcon aria-hidden className="hidden size-3.5 sm:block" strokeWidth={2} />,
    title: "Ask from your phone.",
    body: "Walking into a meeting? Text a question and get the three things that matter, not a wall of links. Sources come when you ask for them.",
    tryIt: "Tap a quick reply.",
    app: <PhoneApp />,
  },
  {
    value: "mcp",
    label: "Your AI tools",
    icon: <TerminalIcon aria-hidden className="hidden size-3.5 sm:block" strokeWidth={2} />,
    title: "Claude, ChatGPT, Cursor: anything that speaks MCP.",
    body: "Connect Luno once and the assistants your team already uses can look things up in your company’s memory, with your permissions and nobody else’s.",
    tryIt: "Allow the tool call, or don’t.",
    app: <TerminalApp />,
  },
]

export function Surfaces() {
  return (
    <section
      id="surfaces"
      aria-labelledby="surfaces-title"
      className="scroll-mt-16 border-t border-rule bg-paper-sunken/60 py-20 sm:py-28"
    >
      <Container className="grid grid-cols-12 gap-x-4 gap-y-10 sm:gap-x-8">
        <div className="col-span-12 lg:col-span-3 lg:pt-3">
          <SectionLabel index="03">Where it works</SectionLabel>
        </div>
        <div className="col-span-12 lg:col-span-9">
          <h2
            id="surfaces-title"
            className="max-w-[18ch] font-serif text-[clamp(2rem,4vw,3.25rem)] leading-[1.04] tracking-[-0.02em]"
          >
            No new tab. It lives where you already are.
          </h2>
          <p className="mt-6 max-w-[40rem] text-[1.1875rem] leading-[1.55] text-ink-2">
            One memory behind every surface, with the same sources, the same permissions and the
            same receipts wherever you ask. Pick one.
          </p>
        </div>

        <Tabs defaultValue="slack" className="col-span-12 gap-0">
          <TabsList
            variant="line"
            aria-label="Where you can use Luno"
            className="h-auto w-full flex-wrap justify-start gap-x-4 border-b border-rule p-0 group-data-[orientation=horizontal]/tabs:h-auto sm:gap-x-6"
          >
            {surfaces.map((surface) => (
              <TabsTrigger
                key={surface.value}
                value={surface.value}
                // The indicator must sit on the list's bottom rule. The vendored
                // trigger sets its offset under a group-data variant, so the
                // override has to use the same variant to win.
                className="h-11 flex-none gap-2 rounded-none px-0 text-[15px] font-normal text-ink-3 after:bg-signal group-data-[orientation=horizontal]/tabs:after:bottom-[-1px] hover:text-ink data-[state=active]:text-ink"
              >
                {surface.icon}
                {surface.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {surfaces.map((surface) => (
            <TabsContent
              key={surface.value}
              value={surface.value}
              className="grid grid-cols-12 gap-x-4 gap-y-8 pt-10 sm:gap-x-8"
            >
              <div className="col-span-12 lg:col-span-4 lg:pt-2">
                <h3 className="font-serif text-[1.625rem] leading-[1.15] tracking-[-0.01em]">
                  {surface.title}
                </h3>
                <p className="mt-3 text-[1.0625rem] leading-[1.6] text-ink-2">{surface.body}</p>
                <p className="mt-6 flex items-baseline gap-3 border-t border-rule pt-4 text-[15px] text-ink-2">
                  <span className="shrink-0 font-mono text-xs tracking-[0.08em] text-ink-3 uppercase">
                    Try it
                  </span>
                  {surface.tryIt}
                </p>
              </div>
              {/* Tall enough for the tallest app, so switching tabs doesn’t shift the page. */}
              <div className="col-span-12 min-w-0 lg:col-span-8 lg:min-h-164">{surface.app}</div>
            </TabsContent>
          ))}
        </Tabs>
      </Container>
    </section>
  )
}
