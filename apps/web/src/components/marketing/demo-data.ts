// The one fictional company every product mock on the site is drawn from.
// Keep it consistent: same people, same project, dates that fall on the
// weekdays they claim (all 2026). If you change a date, check the weekday.

export type Tone = "sand" | "sage" | "rose" | "slate" | "wheat"

export type Person = {
  name: string
  initials: string
  role: string
  tone: Tone
}

export const people = {
  tom: { name: "Tom Becker", initials: "TB", role: "COO", tone: "sand" },
  priya: { name: "Priya Raman", initials: "PR", role: "Engineering lead, Payments", tone: "sage" },
  dana: { name: "Dana Whitfield", initials: "DW", role: "Head of Marketing", tone: "rose" },
  marcus: { name: "Marcus Oyelaran", initials: "MO", role: "Account executive", tone: "slate" },
  sofia: { name: "Sofia Alvarez", initials: "SA", role: "CEO", tone: "wheat" },
  jonah: { name: "Jonah Park", initials: "JP", role: "Support engineer", tone: "sage" },
  leo: { name: "Leo Brandt", initials: "LB", role: "Platform engineer", tone: "slate" },
  sam: { name: "Sam Ortiz", initials: "SO", role: "Support intern", tone: "wheat" },
} satisfies Record<string, Person>

export type Source = {
  tool: string
  title: string
  meta: string
  excerpt: string
}

// Sources behind the hero answer, in citation order.
export const atlasSources: Source[] = [
  {
    tool: "Linear",
    title: "ATL-212 · Retries fail above 2k rps",
    meta: "Opened by Priya Raman · Wed, Sep 9",
    excerpt:
      "Load test at 2,000 rps: p95 retry latency 9.4 s, 3.1% of retries dropped. Not safe to launch on the current queue.",
  },
  {
    tool: "Slack",
    title: "#eng-atlas",
    meta: "Priya Raman · Thu, Sep 10",
    excerpt:
      "Proposal: we move retries onto the new queue before launch. Two weeks, including a second load test. I’d rather slip than ship this.",
  },
  {
    tool: "Meeting",
    title: "Launch sync · transcript 14:32",
    meta: "6 attendees · Fri, Sep 11",
    excerpt:
      "Sofia: “Okay — Oct 14. Dana, can you own the note to customers? Keep it short and specific.”",
  },
]
