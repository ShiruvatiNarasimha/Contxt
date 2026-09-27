import { LiveDemo } from "./live-demo/live-demo"
import { Container, CtaLink, GhostLink } from "./primitives"

const headline: { text: string; em?: boolean }[] = [
  { text: "Your" },
  { text: "company" },
  { text: "already", em: true },
  { text: "knows" },
  { text: "the" },
  { text: "answer." },
]

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      {/* A faint lattice under the demo window: something for it to sit on. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-[26rem] h-[60rem] dot-grid lg:top-[23rem] lg:h-[54rem]"
      />

      <Container className="relative">
        {/* From laptop widths up the hero is set at 90%. `zoom` scales type, spacing and the
            demo together and keeps text crisp; this wrapper still fills the container, so the
            hero lines up with every section below. Touch sizes stay at 100% (44px targets). */}
        <div className="pt-12 pb-20 sm:pt-16 lg:zoom-[0.9] lg:pt-20 lg:pb-28">
          <div className="grid grid-cols-12 gap-x-4 gap-y-8 sm:gap-x-8 lg:items-end">
            <div className="col-span-12 lg:col-span-7">
              <p className="flex items-center gap-2.5 font-mono text-xs tracking-[0.08em] text-ink-3 uppercase motion-safe:animate-rise-in">
                <span className="live-dot size-1.5 rounded-full bg-signal text-signal" />
                Agentic AI, made effortless{" "}
              </p>
              <h1
                id="hero-title"
                className="mt-6 font-serif text-[clamp(3rem,7.4vw,6.25rem)] leading-[0.93] font-normal tracking-[-0.035em]"
              >
                {headline.map((word, i) => (
                  <span key={word.text}>
                    {i > 0 ? " " : null}
                    <span
                      className="inline-block motion-safe:animate-word-in"
                      style={{ animationDelay: `${80 + i * 70}ms` }}
                    >
                      {word.em ? <em>{word.text}</em> : word.text}
                    </span>
                  </span>
                ))}
              </h1>
            </div>

            <div className="col-span-12 motion-safe:animate-rise-in motion-safe:[animation-delay:450ms] lg:col-span-5 lg:pb-3">
              <p className="max-w-[31rem] text-[1.1875rem] leading-[1.55] text-ink-2">
                Muse remembers what your team said, decided and shipped across Slack, email, docs,
                tickets and code, and answers with receipts, or does the follow-up, wherever you
                ask.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <CtaLink href="/signup">Get started</CtaLink>
                <GhostLink href="#demo">Try the live demo</GhostLink>
              </div>
            </div>
          </div>

          <div
            id="demo"
            className="mt-14 scroll-mt-24 motion-safe:animate-rise-in motion-safe:[animation-delay:650ms] sm:mt-16"
          >
            <LiveDemo />
          </div>
        </div>
      </Container>
    </section>
  )
}
