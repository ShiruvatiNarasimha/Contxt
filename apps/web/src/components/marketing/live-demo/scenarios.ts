// The four conversations the hero demo can play. Everything here belongs to the
// Halcyon universe in ../demo-data.ts: same people, dates on real 2026 weekdays,
// ticket and PR numbers that agree with every other mock on the page.
import type { BrandSlug } from "../brand-icons"
import { atlasSources, people, type Person, type Source } from "../demo-data"

/** A tool shown next to a step or source. Slack and meetings use generic glyphs. */
export type Tool = BrandSlug | "slack"

export type Step = {
  /** Shown while working, e.g. "Checking what Tom can open". */
  label: string
  /** Shown once finished, after the label, e.g. "1,284 of 1,902 sources". */
  done: string
  tools?: Tool[]
  ms: number
}

export type Run = string | { cite: number } | { strong: string }
export type Block = { kind: "p" | "li"; runs: Run[] }

export type DemoSource = Source & { icon: Tool }

export type InspectorLine =
  | { kind: "kv"; k: string; v: string }
  | { kind: "count"; items: { label: string; n: number }[]; result: string }
  | { kind: "score"; label: string; tool: Tool; score: number }
  | { kind: "note"; text: string; tone?: "muted" | "signal" | "ok" }

export type StageKey = "understand" | "access" | "search" | "rank" | "write" | "act"

export type Stage = {
  key: StageKey
  /** Server time the stage takes in the real product, shown in the inspector. */
  ms: number
  lines: InspectorLine[]
  /**
   * When the stage completes: a fraction of the thinking phase (0–1), the end
   * of the streamed answer, or the moment the proposed action appears.
   */
  end: number | "answer" | "action"
}

export type Action = {
  tool: Tool
  title: string
  target: string
  preview: string
  approve: string
  done: string
}

export type Scenario = {
  id: string
  /** Label on the suggestion chip. */
  prompt: string
  channel: { name: string; dm?: boolean; members: number }
  asker: Person
  time: string
  history: { author: Person; time: string; text: string }[]
  question: { mention: boolean; text: string }
  steps: Step[]
  /** Summary shown when the steps collapse, after "Worked for N s". */
  worked: string
  answer: Block[]
  sources: DemoSource[]
  action?: Action
  stages: Stage[]
}

export const STAGE_TITLES: Record<StageKey, string> = {
  understand: "Understand",
  access: "Check access",
  search: "Search",
  rank: "Rank",
  write: "Write",
  act: "Propose",
}

const [atlasTicket, atlasThread, atlasSync] = atlasSources

const atlas: Scenario = {
  id: "atlas",
  prompt: "Why did Atlas slip?",
  channel: { name: "launch-atlas", members: 18 },
  asker: people.tom,
  time: "10:12",
  history: [
    {
      author: people.dana,
      time: "9:48",
      text: "Launch comms review moves to Thursday so Sofia can join.",
    },
  ],
  question: {
    mention: true,
    text: "why did Atlas slip to Oct 14? The board deck still says Sep 30.",
  },
  steps: [
    { label: "Understanding the question", done: "Atlas · launch date · why", ms: 650 },
    { label: "Checking what Tom can open", done: "1,284 of 1,902 sources", ms: 600 },
    {
      label: "Reading Linear, Slack and meeting notes",
      done: "46 messages · 3 tickets · 2 transcripts",
      tools: ["linear", "slack", "googlemeet"],
      ms: 1100,
    },
    { label: "Tracing how the date changed", done: "Sep 30 → Oct 14, decided Sep 11", ms: 800 },
    {
      label: "Checking the board deck",
      done: "last edited Aug 28, before the change",
      tools: ["googleslides"],
      ms: 700,
    },
  ],
  worked: "read 51 sources",
  answer: [
    {
      kind: "p",
      runs: [
        "Atlas moved to ",
        { strong: "Oct 14" },
        " after payment retries failed the Sep 9 load test",
        { cite: 1 },
        ". Priya asked for two weeks to move retries onto the new queue",
        { cite: 2 },
        ", and the launch sync on Sep 11 agreed, with Dana owning the note to customers",
        { cite: 3 },
        ".",
      ],
    },
    {
      kind: "p",
      runs: [
        "The board deck was last edited Aug 28, before any of this. Want me to leave Sofia a comment on slide 6?",
      ],
    },
  ],
  sources: [
    { ...atlasTicket, icon: "linear" },
    { ...atlasThread, icon: "slack" },
    { ...atlasSync, icon: "googlemeet" },
  ],
  action: {
    tool: "googleslides",
    title: "Comment on slide 6",
    target: "Q3 board update",
    preview:
      "Atlas now launches Oct 14 (was Sep 30): payment retries failed the Sep 9 load test. Details in ATL-212.",
    approve: "Post comment",
    done: "Comment posted",
  },
  stages: [
    {
      key: "understand",
      ms: 84,
      end: 0.14,
      lines: [
        { kind: "kv", k: "Intent", v: "explain a change" },
        { kind: "kv", k: "Entity", v: "Atlas (project)" },
        { kind: "kv", k: "Window", v: "Aug 4 – today" },
      ],
    },
    {
      key: "access",
      ms: 12,
      end: 0.3,
      lines: [
        { kind: "kv", k: "Tom can open", v: "1,284 of 1,902" },
        { kind: "note", text: "Filtered inside the search, before anything is read." },
      ],
    },
    {
      key: "search",
      ms: 212,
      end: 0.62,
      lines: [
        {
          kind: "count",
          items: [
            { label: "Semantic", n: 48 },
            { label: "Keyword", n: 31 },
            { label: "Graph", n: 17 },
          ],
          result: "20 candidates",
        },
      ],
    },
    {
      key: "rank",
      ms: 146,
      end: 0.88,
      lines: [
        { kind: "score", label: "ATL-212 · load test", tool: "linear", score: 0.94 },
        { kind: "score", label: "#eng-atlas · Sep 10", tool: "slack", score: 0.91 },
        { kind: "score", label: "Launch sync · Sep 11", tool: "googlemeet", score: 0.88 },
        { kind: "score", label: "Q3 board update", tool: "googleslides", score: 0.62 },
      ],
    },
    {
      key: "write",
      ms: 1840,
      end: "answer",
      lines: [
        { kind: "kv", k: "Sources used", v: "3" },
        { kind: "kv", k: "Claims cited", v: "3 of 3" },
        {
          kind: "note",
          text: "Board deck predates the change, so a fix is offered.",
          tone: "muted",
        },
      ],
    },
    {
      key: "act",
      ms: 9,
      end: "action",
      lines: [
        { kind: "note", text: "Proposed: a comment on slide 6." },
        { kind: "note", text: "Nothing is posted until Tom approves.", tone: "signal" },
      ],
    },
  ],
}

const runbooks: Scenario = {
  id: "runbooks",
  prompt: "Stale runbooks, weekly",
  channel: { name: "payments", members: 42 },
  asker: people.priya,
  time: "9:14",
  history: [
    { author: people.leo, time: "9:02", text: "Settlement job is green again after the rename." },
  ],
  question: {
    mention: true,
    text: "every Monday, find the runbooks that no longer match what shipped and tell whoever owns them.",
  },
  steps: [
    { label: "Setting up a weekly check", done: "Mondays at 9:00 · reports here", ms: 700 },
    {
      label: "Comparing 38 runbooks with what shipped",
      done: "212 merged PRs · 64 closed issues since Aug 1",
      tools: ["notion", "github", "linear"],
      ms: 1300,
    },
    {
      label: "Finding who actually owns each page",
      done: "last editors · on-call rota · CODEOWNERS",
      tools: ["notion", "slack", "github"],
      ms: 900,
    },
    { label: "Writing each owner a note", done: "2 owners · 3 pages", ms: 700 },
  ],
  worked: "checked 38 runbooks",
  answer: [
    {
      kind: "p",
      runs: [
        "Set up. Every Monday at 9:00 I’ll compare the payments runbooks in Notion with what merged in GitHub and changed in Linear. Today’s run found three that no longer match:",
      ],
    },
    {
      kind: "li",
      runs: [
        { strong: "Refunds playbook" },
        " still calls the v1 refunds endpoint, removed in PR #2198 on Sep 8",
        { cite: 1 },
        ". Owner: Leo.",
      ],
    },
    {
      kind: "li",
      runs: [
        { strong: "Settlement job" },
        " was renamed to settle-daily in PR #2207",
        { cite: 2 },
        "; steps 2–4 still use the old name. Owner: Leo.",
      ],
    },
    {
      kind: "li",
      runs: [
        { strong: "Support escalation" },
        " still pages #payments-oncall, retired on Sep 21",
        { cite: 3 },
        ". Owner: Jonah.",
      ],
    },
    {
      kind: "p",
      runs: ["I’ve drafted a note for each owner with the change that made the page wrong."],
    },
  ],
  sources: [
    {
      tool: "GitHub",
      icon: "github",
      title: "PR #2198 · Remove v1 refunds endpoint",
      meta: "Merged by Leo Brandt · Tue, Sep 8",
      excerpt: "Deletes /v1/refunds and its client. All callers moved to /v2/refunds in #2171.",
    },
    {
      tool: "GitHub",
      icon: "github",
      title: "PR #2207 · Rename settlement job to settle-daily",
      meta: "Merged by Leo Brandt · Tue, Sep 15",
      excerpt: "Renames the job and its dashboards. The old name stays as an alias until Oct 1.",
    },
    {
      tool: "Slack",
      icon: "slack",
      title: "#incident-process",
      meta: "Jonah Park · Mon, Sep 21",
      excerpt:
        "From today, payment incidents page the payments rotation directly. #payments-oncall is retired.",
    },
  ],
  action: {
    tool: "slack",
    title: "Send 2 notes",
    target: "Leo Brandt, Jonah Park",
    preview:
      "Hi Jonah — the Support escalation runbook still pages #payments-oncall. Since Sep 21 incidents page the payments rotation (your note in #incident-process). Want me to draft the edit?",
    approve: "Send notes",
    done: "Notes sent",
  },
  stages: [
    {
      key: "understand",
      ms: 91,
      end: 0.15,
      lines: [
        { kind: "kv", k: "Intent", v: "recurring task" },
        { kind: "kv", k: "Schedule", v: "Mondays, 9:00" },
        { kind: "kv", k: "Scope", v: "payments runbooks" },
      ],
    },
    {
      key: "access",
      ms: 14,
      end: 0.28,
      lines: [
        { kind: "kv", k: "Priya can open", v: "1,340 of 1,902" },
        { kind: "note", text: "Each weekly run re-checks access, so it never goes stale." },
      ],
    },
    {
      key: "search",
      ms: 688,
      end: 0.66,
      lines: [
        {
          kind: "count",
          items: [
            { label: "Runbooks", n: 38 },
            { label: "Merged PRs", n: 212 },
            { label: "Issues", n: 64 },
          ],
          result: "11 possible mismatches",
        },
      ],
    },
    {
      key: "rank",
      ms: 204,
      end: 0.9,
      lines: [
        { kind: "score", label: "Refunds playbook", tool: "notion", score: 0.97 },
        { kind: "score", label: "Settlement job", tool: "notion", score: 0.93 },
        { kind: "score", label: "Support escalation", tool: "notion", score: 0.89 },
        { kind: "score", label: "Deploy checklist", tool: "notion", score: 0.41 },
      ],
    },
    {
      key: "write",
      ms: 2210,
      end: "answer",
      lines: [
        { kind: "kv", k: "Pages flagged", v: "3 (kept only clear, dated causes)" },
        { kind: "kv", k: "Claims cited", v: "3 of 3" },
      ],
    },
    {
      key: "act",
      ms: 11,
      end: "action",
      lines: [
        { kind: "note", text: "Proposed: 2 direct messages." },
        { kind: "note", text: "Next run: Mon, Oct 5 at 9:00.", tone: "muted" },
        { kind: "note", text: "Nothing is sent until Priya approves.", tone: "signal" },
      ],
    },
  ],
}

const acme: Scenario = {
  id: "acme",
  prompt: "Prep me for Acme",
  channel: { name: "deal-acme", members: 3 },
  asker: people.marcus,
  time: "9:31",
  history: [
    {
      author: people.tom,
      time: "Yesterday",
      text: "Marcus, let’s make sure SSO pricing doesn’t surprise them again.",
    },
  ],
  question: { mention: true, text: "prep me for the Acme renewal call at 10." },
  steps: [
    {
      label: "Gathering everything about Acme",
      done: "41 emails · 2 calls · 1 deal · 1 ticket",
      tools: ["gmail", "hubspot", "googlemeet", "linear"],
      ms: 1200,
    },
    {
      label: "Checking what we promised",
      done: "SSO at Team price, if renewed by Oct 30",
      ms: 800,
    },
    {
      label: "Looking for open problems",
      done: "1 open ticket, fix waiting on review",
      tools: ["linear", "github"],
      ms: 800,
    },
    { label: "Checking who’s new on their side", done: "Maya Chen joined on Sep 14", ms: 700 },
  ],
  worked: "read 45 sources",
  answer: [
    { kind: "p", runs: ["Three things before 10:00:"] },
    {
      kind: "li",
      runs: [
        { strong: "The renewal is due Oct 30." },
        " On the Jun 12 call you offered SSO at the Team price if they renew on time",
        { cite: 1 },
        ". It’s in the order form draft but not on the HubSpot deal",
        { cite: 2 },
        ".",
      ],
    },
    {
      kind: "li",
      runs: [
        { strong: "Their CSV export ticket is still open." },
        " The fix is in PR #2231, waiting on Priya’s review",
        { cite: 3 },
        ".",
      ],
    },
    {
      kind: "li",
      runs: [
        { strong: "Maya Chen is new." },
        " She joined Acme on Sep 14 from Pellam, where she ran procurement. Expect questions about the DPA",
        { cite: 4 },
        ".",
      ],
    },
  ],
  sources: [
    {
      tool: "Google Meet",
      icon: "googlemeet",
      title: "Acme renewal call · transcript 22:15",
      meta: "Fri, Jun 12",
      excerpt: "Marcus: If you renew by the end of October, we’ll include SSO at the Team price.",
    },
    {
      tool: "HubSpot",
      icon: "hubspot",
      title: "Acme — FY27 renewal",
      meta: "Deal · updated Wed, Sep 23",
      excerpt: "Stage: contract sent. Amount $84,000. No notes since Jun 3.",
    },
    {
      tool: "Linear",
      icon: "linear",
      title: "SUP-481 · CSV exports time out on large accounts",
      meta: "Open · fix in PR #2231",
      excerpt:
        "Acme’s weekly export fails above ~40k rows. PR #2231 streams the export instead of buffering it.",
    },
    {
      tool: "Gmail",
      icon: "gmail",
      title: "Intro: Maya Chen (Acme)",
      meta: "Jordan Lee · Mon, Sep 14",
      excerpt:
        "Looping in Maya, who joined us from Pellam to lead procurement. She’ll be on the renewal call.",
    },
  ],
  action: {
    tool: "hubspot",
    title: "Update the deal",
    target: "Acme — FY27 renewal",
    preview:
      "Add note: “SSO included at the Team price if signed by Oct 30 (offered by Marcus on the Jun 12 call).”",
    approve: "Add note",
    done: "Deal updated",
  },
  stages: [
    {
      key: "understand",
      ms: 77,
      end: 0.15,
      lines: [
        { kind: "kv", k: "Intent", v: "meeting prep" },
        { kind: "kv", k: "Entity", v: "Acme (customer)" },
        { kind: "kv", k: "Window", v: "last 6 months" },
      ],
    },
    {
      key: "access",
      ms: 13,
      end: 0.3,
      lines: [
        { kind: "kv", k: "Marcus can open", v: "1,211 of 1,902" },
        { kind: "note", text: "#leadership and board docs are outside his access." },
      ],
    },
    {
      key: "search",
      ms: 240,
      end: 0.64,
      lines: [
        {
          kind: "count",
          items: [
            { label: "Semantic", n: 36 },
            { label: "Keyword", n: 22 },
            { label: "Graph", n: 29 },
          ],
          result: "18 candidates",
        },
      ],
    },
    {
      key: "rank",
      ms: 131,
      end: 0.9,
      lines: [
        { kind: "score", label: "Renewal call · Jun 12", tool: "googlemeet", score: 0.95 },
        { kind: "score", label: "Acme — FY27 renewal", tool: "hubspot", score: 0.92 },
        { kind: "score", label: "SUP-481 · CSV exports", tool: "linear", score: 0.87 },
        { kind: "score", label: "Intro: Maya Chen", tool: "gmail", score: 0.84 },
      ],
    },
    {
      key: "write",
      ms: 2050,
      end: "answer",
      lines: [
        { kind: "kv", k: "Sources used", v: "4" },
        { kind: "kv", k: "Claims cited", v: "4 of 4" },
      ],
    },
    {
      key: "act",
      ms: 10,
      end: "action",
      lines: [
        { kind: "note", text: "Proposed: a note on the HubSpot deal." },
        { kind: "note", text: "HubSpot changes only after Marcus approves.", tone: "signal" },
      ],
    },
  ],
}

const salary: Scenario = {
  id: "salary",
  prompt: "Salaries, as an intern",
  channel: { name: "Muse", dm: true, members: 2 },
  asker: people.sam,
  time: "14:03",
  history: [],
  question: { mention: false, text: "what’s the salary band for senior engineers?" },
  steps: [
    { label: "Understanding the question", done: "compensation · engineering", ms: 650 },
    { label: "Checking what Sam can open", done: "1,106 of 1,902 sources", ms: 700 },
    {
      label: "Searching Notion, Drive and Slack",
      done: "nothing Sam can open matches",
      tools: ["notion", "googledrive", "slack"],
      ms: 1100,
    },
  ],
  worked: "searched 1,106 sources",
  answer: [
    { kind: "p", runs: ["I couldn’t find that in anything you have access to."] },
    {
      kind: "p",
      runs: ["If you think you should be able to see it, a workspace admin can check your access."],
    },
  ],
  sources: [],
  stages: [
    {
      key: "understand",
      ms: 71,
      end: 0.2,
      lines: [
        { kind: "kv", k: "Intent", v: "look up a fact" },
        { kind: "kv", k: "Topic", v: "compensation" },
      ],
    },
    {
      key: "access",
      ms: 12,
      end: 0.45,
      lines: [
        { kind: "kv", k: "Sam can open", v: "1,106 of 1,902" },
        {
          kind: "note",
          text: "2 matches excluded: “Comp bands 2026” (Drive, People team) and a #people-ops thread.",
          tone: "signal",
        },
      ],
    },
    {
      key: "search",
      ms: 164,
      end: 0.8,
      lines: [
        {
          kind: "count",
          items: [
            { label: "Semantic", n: 0 },
            { label: "Keyword", n: 0 },
            { label: "Graph", n: 0 },
          ],
          result: "0 candidates Sam can see",
        },
      ],
    },
    {
      key: "rank",
      ms: 2,
      end: 0.95,
      lines: [{ kind: "note", text: "Nothing to rank.", tone: "muted" }],
    },
    {
      key: "write",
      ms: 410,
      end: "answer",
      lines: [
        { kind: "note", text: "Abstained. Sam is never told those documents exist.", tone: "ok" },
      ],
    },
    {
      key: "act",
      ms: 0,
      end: "answer",
      lines: [{ kind: "note", text: "No action needed.", tone: "muted" }],
    },
  ],
}

export const scenarios: Scenario[] = [atlas, runbooks, acme, salary]
