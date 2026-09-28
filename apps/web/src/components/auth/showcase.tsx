import { CheckIcon, LockIcon } from "lucide-react"

import { AppIcon, ConnectorLogo } from "@/components/app/common/logos"
import { LunoMark } from "@/components/app/common/person"
import type { AppId, ConnectorId } from "@/lib/demo/providers"

const sources: { app: AppId; title: string; meta: string }[] = [
  { app: "linear", title: "ATL-212 · Retries fail above 2k rps", meta: "Wed, Sep 9" },
  { app: "slack", title: "#eng-atlas · retries proposal", meta: "Thu, Sep 10" },
  { app: "meet", title: "Launch sync · transcript 14:32", meta: "Fri, Sep 11" },
]

const steps = [
  "Checked what you can open",
  "Read 46 messages, 3 tickets, 2 transcripts",
  "Traced the date: Sep 30 → Oct 14",
]

const tools: ConnectorId[] = ["slack", "google", "teams", "linear", "github", "notion", "hubspot"]

/** The right half of the sign-in page: one real-looking answer, in the dark band style. */
export function AuthShowcase() {
  return (
    <aside className="dark relative hidden overflow-hidden bg-background text-foreground lg:flex lg:flex-col lg:justify-between lg:p-14">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 dot-grid [mask-image:radial-gradient(ellipse_80%_70%_at_60%_40%,black_20%,transparent_75%)] opacity-60"
      />
      <p className="relative flex items-center gap-2.5 font-mono text-xs tracking-[0.08em] text-ink-3 uppercase">
        <span className="live-dot size-1.5 rounded-full bg-signal text-signal" />
        Shared memory for your company
      </p>

      <figure className="relative mx-auto w-full max-w-[520px] motion-safe:animate-rise-in">
        <div className="overflow-hidden rounded-lg border border-rule bg-paper-raised shadow-[0_30px_80px_-40px_rgb(0_0_0/0.8)]">
          <div className="flex items-center justify-between border-b border-rule px-4 py-2.5 font-mono text-[11px] text-ink-3">
            <span>Ask Luno</span>
            <span className="inline-flex items-center gap-1.5">
              <LockIcon aria-hidden className="size-3" strokeWidth={2} />
              Only you
            </span>
          </div>
          <div className="space-y-4 px-5 py-5 text-[13px] leading-relaxed">
            <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-paper-sunken px-3 py-2 text-ink">
              Why did Atlas slip to Oct 14? The board deck still says Sep 30.
            </p>
            <div className="flex gap-3">
              <LunoMark size="md" />
              <div className="min-w-0 space-y-2.5">
                <ul className="space-y-1 font-mono text-[11px] text-ink-3">
                  {steps.map((s) => (
                    <li key={s} className="flex items-center gap-1.5">
                      <CheckIcon aria-hidden className="size-3 text-ok" strokeWidth={2.5} />
                      {s}
                    </li>
                  ))}
                </ul>
                <p className="text-ink">
                  Atlas moved to <strong className="font-semibold">Oct 14</strong> after payment
                  retries failed the Sep 9 load test
                  <sup className="ml-px font-mono text-[10px] text-signal">1</sup>. Priya asked for
                  two weeks to move retries onto the new queue
                  <sup className="ml-px font-mono text-[10px] text-signal">2</sup>, and the launch
                  sync on Sep 11 agreed
                  <sup className="ml-px font-mono text-[10px] text-signal">3</sup>.
                </p>
                <ol className="space-y-1 border-l border-rule pl-3">
                  {sources.map((s, i) => (
                    <li
                      key={s.title}
                      className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-ink-3"
                    >
                      <span className="w-2 text-signal tabular-nums">{i + 1}</span>
                      <AppIcon app={s.app} className="size-3" />
                      <span className="truncate">{s.title}</span>
                      <span className="ml-auto shrink-0">{s.meta}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </div>
      </figure>

      <div className="relative">
        <p className="max-w-[26ch] font-serif text-[2rem] leading-[1.1] tracking-[-0.02em]">
          Answers with receipts, <em>inside</em> everyone’s permissions.
        </p>
        <div className="mt-6 flex items-center gap-3">
          {tools.map((t) => (
            <span
              key={t}
              className="inline-flex size-8 items-center justify-center rounded-md border border-rule bg-paper-raised [&_svg]:size-4"
            >
              <ConnectorLogo id={t} />
            </span>
          ))}
        </div>
      </div>
    </aside>
  )
}
