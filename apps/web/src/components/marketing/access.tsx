import { Container } from "./primitives"
import { WaitlistForm } from "./waitlist-form"

const next = [
  {
    title: "We talk first",
    detail:
      "A short call to look at your tools and agree what Luno reads, and what it never touches.",
  },
  {
    title: "We connect it together",
    detail:
      "Slack and Google to start. Exclude any channel, folder or person before a single message is read.",
  },
  {
    title: "You ask the same day",
    detail:
      "Useful answers within the hour. A full history takes up to a day for a large workspace.",
  },
]

export function Access() {
  return (
    <section
      id="access"
      aria-labelledby="access-title"
      className="scroll-mt-16 border-t border-rule py-24 sm:py-32"
    >
      <Container className="grid grid-cols-12 gap-x-4 gap-y-12 sm:gap-x-8">
        <div className="col-span-12 lg:col-span-7">
          <h2
            id="access-title"
            className="font-serif text-[clamp(2.75rem,6vw,5rem)] leading-[0.98] tracking-[-0.03em]"
          >
            Stop asking <em>around</em>.
          </h2>
          <p className="mt-7 max-w-[32rem] text-[1.1875rem] leading-[1.55] text-ink-2">
            We’re onboarding teams of 20 to 500 people, a few at a time, and setting each one up
            ourselves. Tell us where to reach you.
          </p>
          <ol className="mt-12 grid border-t border-rule sm:grid-cols-3">
            {next.map((step, i) => (
              <li
                key={step.title}
                className="border-b border-rule py-5 sm:border-b-0 sm:border-l sm:px-5 sm:first:border-l-0 sm:first:pl-0"
              >
                <p className="font-mono text-xs text-ink-3 tabular-nums">
                  {String(i + 1).padStart(2, "0")}
                </p>
                <p className="mt-2 font-serif text-[1.25rem] leading-tight tracking-[-0.01em]">
                  {step.title}
                </p>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{step.detail}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="col-span-12 sm:col-span-8 md:col-span-6 lg:col-span-4 lg:col-start-9 lg:pt-3">
          <WaitlistForm />
        </div>
      </Container>
    </section>
  )
}
