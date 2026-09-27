import { Race } from "./demos/race/race"
import { Container, SectionLabel } from "./primitives"

const costs = [
  {
    term: "Asked twice",
    detail: "The same questions land in the same three people’s DMs, every week.",
  },
  {
    term: "Decided in the dark",
    detail:
      "Decisions get made without the thread that explains why the last one went the way it did.",
  },
  {
    term: "Onboarding by archaeology",
    detail:
      "New hires spend their first month digging through old channels to learn how things got this way.",
  },
]

export function Problem() {
  return (
    <section aria-labelledby="problem-title" className="py-20 sm:py-28">
      <Container>
        <div className="grid grid-cols-12 gap-x-4 gap-y-8 sm:gap-x-8">
          <div className="col-span-12 lg:col-span-3 lg:pt-3">
            <SectionLabel index="01">The problem</SectionLabel>
          </div>
          <div className="col-span-12 lg:col-span-9">
            <h2
              id="problem-title"
              className="max-w-[19ch] font-serif text-[clamp(2rem,4vw,3.25rem)] leading-[1.04] tracking-[-0.02em]"
            >
              It was all written down. Finding it took four hours.
            </h2>
            <p className="mt-6 max-w-[40rem] text-[1.1875rem] leading-[1.55] text-ink-2">
              Here is the question from the demo above, asked the way most teams ask it today: in
              the channel, then in DMs, then to whoever might know. Same company, same Thursday,
              both at 10:12.
            </p>
          </div>
        </div>

        <figure className="mt-12 sm:mt-14">
          <Race />
        </figure>

        <div className="mt-16 grid grid-cols-12 gap-x-4 gap-y-6 sm:mt-20 sm:gap-x-8">
          <p className="col-span-12 font-serif text-[1.5rem] leading-tight tracking-[-0.01em] lg:col-span-3">
            It isn’t just Tom.
          </p>
          <dl className="col-span-12 grid border-t border-rule sm:grid-cols-3 lg:col-span-9">
            {costs.map((cost) => (
              <div
                key={cost.term}
                className="border-b border-rule py-6 sm:border-b-0 sm:border-l sm:px-6 sm:first:border-l-0 sm:first:pl-0"
              >
                <dt className="font-serif text-[1.3125rem] tracking-[-0.01em]">{cost.term}</dt>
                <dd className="mt-2 text-[15px] leading-relaxed text-ink-2">{cost.detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Container>
    </section>
  )
}
