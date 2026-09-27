import type { ReactNode } from "react"

import { ActionsDemo } from "./demos/actions/actions-demo"
import { ConflictDemo } from "./demos/conflict/conflict-demo"
import { MemoryEngine } from "./demos/memory/memory-engine"
import { Container, FigCaption, SectionLabel } from "./primitives"

type Chapter = {
  id: string
  numeral: string
  kicker: string
  title: string
  body: ReactNode
  figure: string
  caption: ReactNode
  demo: ReactNode
}

const chapters: Chapter[] = [
  {
    id: "remember",
    numeral: "i",
    kicker: "Remember",
    title: "It remembers how things changed, and why.",
    body: (
      <>
        Muse reads every message, ticket, doc and meeting once, as it happens. It links each one to
        the people, projects and customers it mentions, pulls out the facts with their dates, and
        notices when a new fact replaces an old one. Every fact keeps its source, and the
        permissions it came with.
      </>
    ),
    figure: "1",
    caption: <></>,
    demo: <MemoryEngine />,
  },
  {
    id: "reconcile",
    numeral: "ii",
    kicker: "Reconcile",
    title: "One answer, even when the docs disagree.",
    body: (
      <>
        Search would show you both and let you guess. Muse compares them: which is newer, which one
        is the authority, who owns each. It answers from the current one and asks the owner of the
        stale one to fix it. Once someone verifies the answer, it’s the answer until it’s due for a
        re-check.
      </>
    ),
    figure: "2",
    caption: (
      <>
        Jonah asks how long the free trial is, and two documents disagree. Ask Marcus to fix his,
        then verify the answer as Dana, and see what the next person gets.
      </>
    ),
    demo: <ConflictDemo />,
  },
  {
    id: "act",
    numeral: "iii",
    kicker: "Act",
    title: "It does the follow-up, and asks before it sends.",
    body: (
      <>
        Muse drafts the email, updates the deal, files the ticket. But the model can only propose. A
        separate executor does the work, exactly once, after a person or a rule you set says yes.
        Instructions hidden inside an email are read as text and never followed.
      </>
    ),
    figure: "3",
    caption: (
      <>
        What Muse proposed after Marcus’s 10:00 call with Acme, plus one request it refused. Approve
        the email, switch the HubSpot rule to automatic, and open the third.
      </>
    ),
    demo: <ActionsDemo />,
  },
]

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className="scroll-mt-16 border-t border-rule py-20 sm:py-28"
    >
      <Container>
        <div className="grid grid-cols-12 gap-x-4 gap-y-8 sm:gap-x-8">
          <div className="col-span-12 lg:col-span-3 lg:pt-3">
            <SectionLabel index="02">How it works</SectionLabel>
          </div>
          <div className="col-span-12 lg:col-span-9">
            <h2
              id="how-title"
              className="max-w-[18ch] font-serif text-[clamp(2rem,4vw,3.25rem)] leading-[1.04] tracking-[-0.02em]"
            >
              Three things search can’t do.
            </h2>
            <p className="mt-6 max-w-[40rem] text-[1.1875rem] leading-[1.55] text-ink-2">
              Search hands you documents and leaves the reading to you. Muse reads them as they’re
              written, keeps track of what changed, notices when they disagree, and does the
              follow-up when you say yes. Each figure below walks through one of those, step by
              step.
            </p>
            <ol className="mt-8 flex flex-wrap gap-x-8 gap-y-2 text-[15px]">
              {chapters.map((chapter) => (
                <li key={chapter.id}>
                  <a
                    href={`#${chapter.id}`}
                    className="text-ink-2 transition-colors hover:text-ink"
                  >
                    <span className="mr-1.5 font-serif text-ink-3 italic">{chapter.numeral}.</span>
                    {chapter.kicker}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {chapters.map((chapter) => (
          <article
            key={chapter.id}
            id={chapter.id}
            aria-labelledby={`${chapter.id}-title`}
            className="mt-20 scroll-mt-24 sm:mt-28"
          >
            <div className="grid grid-cols-12 gap-x-4 gap-y-4 border-t border-rule pt-8 sm:gap-x-8">
              <p className="col-span-12 font-mono text-xs tracking-[0.08em] text-ink-3 uppercase lg:col-span-3 lg:pt-2">
                <span className="font-serif text-sm tracking-normal normal-case italic">
                  {chapter.numeral}.
                </span>{" "}
                {chapter.kicker}
              </p>
              <h3
                id={`${chapter.id}-title`}
                className="col-span-12 font-serif text-[clamp(1.75rem,2.6vw,2.25rem)] leading-[1.08] tracking-[-0.015em] md:col-span-6 lg:col-span-4"
              >
                {chapter.title}
              </h3>
              <p className="col-span-12 text-[1.0625rem] leading-[1.6] text-ink-2 md:col-span-6 lg:col-span-5">
                {chapter.body}
              </p>
            </div>
            <figure className="mt-10">
              {chapter.demo}
              <FigCaption figure={chapter.figure}>{chapter.caption}</FigCaption>
            </figure>
          </article>
        ))}
      </Container>
    </section>
  )
}
