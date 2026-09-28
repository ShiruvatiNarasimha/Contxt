import { BriefEngine } from "./demos/brief/brief-engine"
import { Container, SectionLabel } from "./primitives"

export function Proactive() {
  return (
    <section aria-labelledby="proactive-title" className="border-t border-rule py-20 sm:py-28">
      <Container className="grid grid-cols-12 gap-x-4 gap-y-10 sm:gap-x-8">
        <div className="col-span-12 lg:col-span-3 lg:pt-3">
          <SectionLabel index="04">Proactive</SectionLabel>
        </div>
        <div className="col-span-12 lg:col-span-9">
          <h2
            id="proactive-title"
            className="max-w-[20ch] font-serif text-[clamp(2rem,4vw,3.25rem)] leading-[1.04] tracking-[-0.02em]"
          >
            It speaks up when it matters. Otherwise, it stays quiet.
          </h2>
          <p className="mt-6 max-w-[40rem] text-[1.1875rem] leading-[1.55] text-ink-2">
            Luno notices what’s about to go wrong: a promise that slipped, a meeting nobody prepared
            for, a doc about to mislead a new hire. Then it tells the one person who can fix it.
            Everything else waits, goes to whoever owns it, or never gets sent.
          </p>
        </div>

        {/* Two cells of this grid: Priya’s settings, and what they do to her Thursday. */}
        <BriefEngine />
      </Container>
    </section>
  )
}
