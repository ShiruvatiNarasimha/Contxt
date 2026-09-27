// Usage and quality numbers for Home and Insights. Generated from a fixed seed so
// they are identical on every render and every machine, and derived from one daily
// series so the totals, deltas and charts always agree with each other.
import { addDays, DEMO_TODAY } from "./time"

export type SurfaceKey = "web" | "slack" | "teams" | "email" | "mcp"

export const SURFACES: { key: SurfaceKey; label: string }[] = [
  { key: "web", label: "Web" },
  { key: "slack", label: "Slack" },
  { key: "teams", label: "Teams" },
  { key: "email", label: "Email" },
  { key: "mcp", label: "MCP" },
]

export type Day = Record<SurfaceKey, number> & {
  date: string
  total: number
  /** Share of rated answers marked helpful. */
  helpful: number
  /** Answers that abstained because nothing the asker could open covered it. */
  abstained: number
}

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const MINUTES_SAVED_PER_ANSWER = 6.5

const DAYS = 90
const WEEKDAY_FACTOR = [0.16, 0.95, 1.05, 1.08, 1.02, 0.84, 0.14] // Sun..Sat
const TEAMS_CONNECTED = "2026-09-08"

function build(): Day[] {
  const rand = mulberry32(20260924)
  const start = addDays(DEMO_TODAY, -(DAYS - 1))
  const out: Day[] = []
  for (let i = 0; i < DAYS; i++) {
    const date = addDays(start, i)
    const [y, m, d] = date.split("-").map(Number)
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
    const progress = i / (DAYS - 1)
    const base = 96 + 118 * progress
    let volume = base * WEEKDAY_FACTOR[dow] * (0.92 + rand() * 0.16)
    // It is 09:12 on the last day: only the morning so far.
    if (date === DEMO_TODAY) volume *= 0.24

    const teamsOn = date >= TEAMS_CONNECTED
    const teamsDays = teamsOn
      ? Math.max(0, (Date.UTC(y, m - 1, d) - Date.UTC(2026, 8, 8)) / 86_400_000)
      : 0
    const shares: Record<SurfaceKey, number> = {
      web: 0.36 - 0.06 * progress,
      slack: 0.44 - 0.04 * progress,
      teams: teamsOn ? Math.min(0.13, 0.02 + teamsDays * 0.008) : 0,
      email: 0.08,
      mcp: 0.015 + 0.06 * progress,
    }
    const sum = Object.values(shares).reduce((a, b) => a + b, 0)
    const row = { date } as Day
    let total = 0
    for (const s of SURFACES) {
      const n = Math.round((volume * shares[s.key]) / sum)
      row[s.key] = n
      total += n
    }
    row.total = total
    row.helpful = Math.min(0.97, 0.84 + 0.08 * progress + (rand() - 0.5) * 0.03)
    row.abstained = Math.round(total * (0.075 - 0.02 * progress + (rand() - 0.5) * 0.01))
    out.push(row)
  }
  return out
}

/** The last 90 days, oldest first. */
export const daily: Day[] = build()

export type Range = 7 | 30 | 90

export function lastDays(n: Range) {
  return daily.slice(-n)
}

function sumOf(rows: Day[], key: keyof Day) {
  return rows.reduce((a, r) => a + (r[key] as number), 0)
}

export function summarize(n: Range) {
  const now = daily.slice(-n)
  const before = daily.slice(-2 * n, -n)
  const questions = sumOf(now, "total")
  const previous = sumOf(before, "total")
  const abstained = sumOf(now, "abstained")
  const helpful = now.reduce((a, r) => a + r.helpful * r.total, 0) / Math.max(1, questions)
  return {
    questions,
    delta: previous ? (questions - previous) / previous : 0,
    abstainRate: abstained / Math.max(1, questions),
    helpful,
    // An estimate, and the UI says so: 6.5 minutes saved per answered question.
    hoursSaved: Math.round(((questions - abstained) * MINUTES_SAVED_PER_ANSWER) / 60),
    askers: Math.min(118, Math.round(62 + n * 0.9)),
    medianSeconds: 4.2,
    citationCoverage: 0.968,
  }
}

export const topics = [
  { label: "Atlas launch", count: 612, entity: "atlas" },
  { label: "Acme renewal", count: 418, entity: "acme" },
  { label: "Pricing and trials", count: 301, entity: "pricing-trials" },
  { label: "Pellam rollout", count: 244, entity: "pellam" },
  { label: "On-call and incidents", count: 198 },
  { label: "Refunds", count: 171 },
  { label: "Security and the DPA", count: 129 },
  { label: "Hiring", count: 88 },
]

export const adoption = [
  { team: "Engineering", active: 34, members: 36 },
  { team: "Customer success", active: 10, members: 11 },
  { team: "Sales", active: 14, members: 16 },
  { team: "Support", active: 19, members: 22 },
  { team: "Product", active: 8, members: 10 },
  { team: "Marketing", active: 8, members: 12 },
  { team: "Finance", active: 3, members: 6 },
  { team: "People", active: 3, members: 7 },
]

export const gaps = [
  {
    question: "What’s our parental leave policy?",
    asked: 14,
    owner: "nadia" as const,
    where: "No doc covers it",
  },
  {
    question: "Do we support Okta SCIM?",
    asked: 9,
    owner: "felix" as const,
    where: "Only a Slack thread from 2024",
  },
  {
    question: "Is there a nonprofit discount?",
    asked: 7,
    owner: "tom" as const,
    where: "No doc covers it",
  },
  {
    question: "How do I expense a conference?",
    asked: 6,
    owner: "omar" as const,
    where: "Finance FAQ is in Drive › Legal (excluded)",
  },
  {
    question: "Which regions does Orbit Freight ship to?",
    asked: 5,
    owner: "daniel" as const,
    where: "Only in HubSpot notes from 2025",
  },
]

export const mostCited = [
  { doc: "notion-atlas-plan", cited: 212 },
  { doc: "linear-atl-212", cited: 188 },
  { doc: "notion-pricing-trials", cited: 164 },
  { doc: "hubspot-acme-deal", cited: 131 },
  { doc: "notion-refund-policy", cited: 117 },
]

export const spend = {
  used: 1942,
  budget: 4000,
  perAnswer: 0.061,
  cacheHit: 0.64,
  // Share of spend by route; extraction is the biggest variable cost (docs/llm.md §7).
  byRoute: [
    { label: "Answers", share: 0.41 },
    { label: "Extraction", share: 0.47 },
    { label: "Briefs", share: 0.08 },
    { label: "Evals", share: 0.04 },
  ],
}

export const knowledgeStats = {
  documents: 328_114,
  chunks: 1_902_448,
  entities: 4_812,
  facts: 52_907,
  decisions: 1_284,
  learnedToday: 1_204,
}
