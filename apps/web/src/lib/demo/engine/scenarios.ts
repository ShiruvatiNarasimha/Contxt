// Scripted answers for the questions a demo is likely to hit. They are not canned
// replies: each sentence names the sources it rests on, and the planner drops (or
// swaps for an alternative) any sentence whose sources the readers can’t all open, so
// the same question answers differently for the COO, an intern, or a shared channel.
import type { ActionKind, Preview } from "../actions"
import type { AppId } from "../providers"

export type RunSpec = string | { cite: string } | { strong: string }

export type BlockSpec = {
  kind: "p" | "li"
  runs: RunSpec[]
  /** Also requires these (uncited) sources to be open to every reader. */
  requires?: string[]
  /** Tried in order when this block can’t be used as written. */
  alt?: BlockSpec[]
  /** Text that only makes sense next to a cited block. */
  connective?: boolean
  /** “{Count}” / “{count}” become “Three things” / “three things” for the list below. */
  count?: boolean
}

export type StepSpec = {
  label: string
  done: string
  apps?: AppId[]
  ms: number
  /** Shown only if one of these is open to every reader (so a step never hints at a hidden source). */
  needs?: string[]
}

export type ActionSpec = {
  id: string
  kind: ActionKind
  app: AppId
  title: string
  target: string
  preview: Preview
  approve: string
  external: boolean
  requires: string[]
}

export type Scenario = {
  id: string
  title: string
  /** Every group must match at least one (stemmed) word in the question. */
  triggers: string[][]
  intent: string
  entity?: string
  window?: string
  pool: number
  search: [semantic: number, keyword: number, graph: number]
  steps: StepSpec[]
  blocks: BlockSpec[]
  /** Ranked but not cited: shows the reader what was weighed. */
  consider?: string[]
  writeNote?: { text: string; requires?: string[] }
  action?: ActionSpec
  followups: string[]
  /** Sensitive topics: say plainly that nothing was found; never offer nearby documents. */
  noFallback?: boolean
}

export const scenarios: Scenario[] = [
  {
    id: "atlas-why",
    title: "Why Atlas moved to Oct 14",
    triggers: [
      ["atlas", "atl"],
      ["slip", "move", "delay", "late", "push", "why", "date", "oct", "launch", "when", "sep"],
    ],
    intent: "explain a change",
    entity: "Atlas (project)",
    window: "Aug 4 – today",
    pool: 1902,
    search: [48, 31, 17],
    steps: [
      { label: "Understanding the question", done: "Atlas · launch date · why", ms: 650 },
      {
        label: "Reading Linear, Slack and meeting notes",
        done: "46 messages · 3 tickets · 2 transcripts",
        apps: ["linear", "slack", "meet"],
        ms: 1100,
      },
      { label: "Tracing how the date changed", done: "Sep 30 → Oct 14, decided Sep 11", ms: 800 },
      {
        label: "Checking the board deck",
        done: "last edited Aug 28, before the change",
        apps: ["slides"],
        ms: 700,
        needs: ["slides-q3-board"],
      },
    ],
    blocks: [
      {
        kind: "p",
        runs: [
          "Atlas moved to ",
          { strong: "Oct 14" },
          " after payment retries failed the Sep 9 load test",
          { cite: "linear-atl-212" },
          ". Priya asked for two weeks to move retries onto the new queue",
          { cite: "slack-eng-atlas-proposal" },
          ", and the launch sync on Sep 11 agreed, with Dana owning the note to customers",
          { cite: "meet-launch-sync" },
          ".",
        ],
        alt: [
          {
            kind: "p",
            runs: [
              "Atlas moved to ",
              { strong: "Oct 14" },
              " after payment retries failed the Sep 9 load test",
              { cite: "linear-atl-212" },
              ". Priya asked for two weeks to move retries onto the new queue",
              { cite: "slack-eng-atlas-proposal" },
              ", and the launch plan was updated to Oct 14 on Sep 11",
              { cite: "notion-atlas-plan" },
              ".",
            ],
          },
        ],
      },
      {
        kind: "p",
        runs: [
          "What’s left: the second load test at 3k rps still has no date",
          { cite: "linear-atl-219" },
          ", and go/no-go is Tue, Oct 13",
          { cite: "notion-atlas-plan" },
          ".",
        ],
      },
      {
        kind: "p",
        runs: [
          "The board deck was last edited Aug 28, before any of this, and slide 6 still says Sep 30",
          { cite: "slides-q3-board" },
          ". Want me to leave Sofia a comment on slide 6?",
        ],
      },
    ],
    consider: ["cal-atlas-go-no-go", "slack-launch-atlas-note"],
    writeNote: {
      text: "The board deck predates the change, so a fix is offered.",
      requires: ["slides-q3-board"],
    },
    action: {
      id: "act-slide6",
      kind: "doc-comment",
      app: "slides",
      title: "Comment on slide 6 for Sofia",
      target: "Q3 board update · slide 6",
      preview: {
        body: "Atlas now launches Oct 14 (was Sep 30): payment retries failed the Sep 9 load test. Details in ATL-212. The board meets Oct 1.",
      },
      approve: "Post comment",
      external: false,
      requires: ["slides-q3-board"],
    },
    followups: [
      "What changed on Atlas since Monday?",
      "Who knows the payment retry queue best?",
      "What did we believe about Atlas on Sep 10?",
    ],
  },
  {
    id: "acme-prep",
    title: "Prep for the Acme renewal call",
    triggers: [
      ["acme"],
      ["prep", "prepare", "call", "renewal", "meet", "brief", "ready", "10", "before"],
    ],
    intent: "meeting prep",
    entity: "Acme (customer)",
    window: "last 6 months",
    pool: 1688,
    search: [36, 22, 29],
    steps: [
      {
        label: "Gathering everything about Acme",
        done: "41 emails · 2 calls · 1 deal · 1 ticket",
        apps: ["gmail", "hubspot", "meet", "linear"],
        ms: 1200,
      },
      {
        label: "Checking what we promised",
        done: "SSO at the Team price, if renewed by Oct 30",
        ms: 800,
        needs: ["meet-acme-renewal-jun12", "drive-acme-order-form"],
      },
      {
        label: "Looking for open problems",
        done: "1 open ticket, fix waiting on review",
        apps: ["linear", "github"],
        ms: 800,
      },
      {
        label: "Checking who’s new on their side",
        done: "Maya Chen joined on Sep 14",
        ms: 700,
        needs: ["gmail-maya-intro"],
      },
    ],
    blocks: [
      { kind: "p", runs: ["{Count} before 10:00:"], connective: true, count: true },
      {
        kind: "li",
        runs: [
          { strong: "The renewal is due Oct 30." },
          " On the Jun 12 call Marcus offered SSO at the Team price if they renew on time",
          { cite: "meet-acme-renewal-jun12" },
          ". It’s in order form v3",
          { cite: "drive-acme-order-form" },
          " but not on the HubSpot deal yet",
          { cite: "hubspot-acme-deal" },
          ".",
        ],
        alt: [
          {
            kind: "li",
            runs: [
              { strong: "The renewal is due Oct 30." },
              " Order form v3 includes SSO at the Team price if it’s countersigned by then",
              { cite: "drive-acme-order-form" },
              ".",
            ],
          },
        ],
      },
      {
        kind: "li",
        runs: [
          { strong: "Their CSV export ticket is still open." },
          " The fix is in PR #2231, waiting on review",
          { cite: "linear-sup-481" },
          "; Priya said she’d review it by Wednesday",
          { cite: "slack-support-eng-review" },
          ".",
        ],
      },
      {
        kind: "li",
        runs: [
          { strong: "Maya Chen is new." },
          " She joined Acme on Sep 14 from Pellam, where she ran procurement, and will want to see the DPA",
          { cite: "gmail-maya-intro" },
          ". The current one is in the Security pack",
          { cite: "drive-dpa" },
          ".",
        ],
        alt: [
          {
            kind: "li",
            runs: [
              { strong: "Maya Chen is new." },
              " She joined Acme on Sep 14 from Pellam, where she ran procurement, and will want to see the DPA",
              { cite: "gmail-maya-intro" },
              ".",
            ],
          },
        ],
      },
      {
        kind: "li",
        runs: [
          { strong: "Room on price:" },
          " leadership approved up to 12% off for a two-year term",
          { cite: "slack-leadership-discount" },
          "; order form v3 offers 8%",
          { cite: "drive-acme-order-form" },
          ".",
        ],
      },
    ],
    consider: ["sheets-q3-pipeline", "gmail-jordan-order-form"],
    writeNote: {
      text: "Kept to four points; the deal note is offered because it’s missing.",
      requires: ["hubspot-acme-deal"],
    },
    action: {
      id: "act-acme-note",
      kind: "hubspot-note",
      app: "hubspot",
      title: "Add the SSO terms to the Acme deal",
      target: "Acme — FY27 renewal",
      preview: {
        body: "SSO included at the Team price if signed by Oct 30 (offered by Marcus on the Jun 12 call; in order form v3).",
      },
      approve: "Add note",
      external: false,
      requires: ["hubspot-acme-deal", "drive-acme-order-form"],
    },
    followups: [
      "What did we promise Acme on SSO pricing?",
      "Where does the CSV export fix stand?",
      "What does Pellam need before rollout?",
    ],
  },
  {
    id: "acme-sso",
    title: "What we promised Acme on SSO",
    triggers: [["sso"], ["acme", "promise", "offer", "pricing", "price", "team"]],
    intent: "look up a commitment",
    entity: "Acme (customer)",
    window: "Jun 1 – today",
    pool: 1688,
    search: [22, 18, 14],
    steps: [
      {
        label: "Reading the Jun 12 call, the order form and the deal",
        done: "1 transcript · 3 docs · 1 deal",
        apps: ["meet", "docs", "hubspot"],
        ms: 1300,
      },
      { label: "Checking it made it into writing", done: "order form yes, deal no", ms: 800 },
    ],
    blocks: [
      {
        kind: "p",
        runs: [
          "On the Jun 12 call Marcus offered SSO at the Team price if Acme renews by Oct 30",
          { cite: "meet-acme-renewal-jun12" },
          ". It’s in order form v3",
          { cite: "drive-acme-order-form" },
          " but not on the HubSpot deal yet",
          { cite: "hubspot-acme-deal" },
          ". Want me to add it?",
        ],
        alt: [
          {
            kind: "p",
            runs: [
              "Order form v3 includes SSO at the Team price if the renewal is countersigned by Oct 30",
              { cite: "drive-acme-order-form" },
              ".",
            ],
          },
        ],
      },
    ],
    action: {
      id: "act-acme-note",
      kind: "hubspot-note",
      app: "hubspot",
      title: "Add the SSO terms to the Acme deal",
      target: "Acme — FY27 renewal",
      preview: {
        body: "SSO included at the Team price if signed by Oct 30 (offered by Marcus on the Jun 12 call; in order form v3).",
      },
      approve: "Add note",
      external: false,
      requires: ["hubspot-acme-deal"],
    },
    followups: ["Prep me for the Acme renewal call", "Who approves discounts above 10%?"],
  },
  {
    id: "trial",
    title: "How long the free trial is",
    triggers: [["trial"]],
    intent: "look up a fact",
    entity: "Free trial (topic)",
    window: "all time",
    pool: 1204,
    search: [19, 12, 6],
    steps: [
      {
        label: "Searching pricing, playbooks and support macros",
        done: "7 matches",
        apps: ["notion", "docs", "slack"],
        ms: 1100,
      },
      {
        label: "Comparing what they say",
        done: "2 sources disagree",
        ms: 700,
        needs: ["drive-sales-playbook"],
      },
      {
        label: "Comparing what they say",
        done: "they agree",
        ms: 500,
        needs: ["notion-macro-trial"],
      },
    ],
    blocks: [
      {
        kind: "p",
        runs: [
          { strong: "14 days." },
          " The pricing page changed it on Sep 3",
          { cite: "notion-pricing-trials" },
          ". The sales playbook still says 30 days",
          { cite: "drive-sales-playbook" },
          ", but it was written in March, before the change. Want me to ask Marcus to update it?",
        ],
        alt: [
          {
            kind: "p",
            runs: [
              { strong: "14 days" },
              " on every plan, with no card required",
              { cite: "notion-pricing-trials" },
              ". Support can extend a trial once, by 7 days",
              { cite: "notion-macro-trial" },
              ".",
            ],
          },
        ],
      },
    ],
    consider: ["notion-macro-trial", "slack-support-trial"],
    writeNote: {
      text: "Two sources disagree: answered from the newer one, which Marketing owns.",
      requires: ["drive-sales-playbook"],
    },
    action: {
      id: "act-playbook",
      kind: "slack-message",
      app: "slack",
      title: "Ask Marcus to update the sales playbook",
      target: "Marcus Oyelaran",
      preview: {
        to: "Marcus Oyelaran",
        body: "Hi Marcus, the sales playbook still says trials run 30 days. The pricing page changed it to 14 on Sep 3, and a customer was quoted 30 this morning. Could you update the playbook?",
      },
      approve: "Send",
      external: false,
      requires: ["drive-sales-playbook"],
    },
    followups: [
      "Can support extend a trial?",
      "Who owns the pricing page?",
      "What’s our refund policy?",
    ],
  },
  {
    id: "runbooks",
    title: "Runbooks that no longer match what shipped",
    triggers: [
      ["runbook"],
      ["stale", "outdat", "wrong", "match", "old", "check", "find", "every", "week"],
    ],
    intent: "find stale docs",
    window: "since Aug 1",
    pool: 1340,
    search: [38, 212, 64],
    steps: [
      {
        label: "Comparing 38 runbooks with what shipped",
        done: "212 merged PRs · 64 closed issues since Aug 1",
        apps: ["notion", "github", "linear"],
        ms: 1300,
      },
      {
        label: "Finding who actually owns each page",
        done: "last editors · on-call rota · CODEOWNERS",
        apps: ["notion", "slack", "github"],
        ms: 900,
      },
      { label: "Writing each owner a note", done: "2 owners · 3 pages", ms: 700 },
    ],
    blocks: [
      { kind: "p", runs: ["{Count} no longer match what shipped:"], connective: true, count: true },
      {
        kind: "li",
        runs: [
          { strong: "Refunds playbook" },
          " still calls the v1 refunds endpoint",
          { cite: "notion-refunds-playbook" },
          ", removed in PR #2198 on Sep 8",
          { cite: "github-pr-2198" },
          ". Owner: Leo.",
        ],
      },
      {
        kind: "li",
        runs: [
          { strong: "Settlement job runbook" },
          " uses the old job name; PR #2207 renamed it to settle-daily and the alias goes on Oct 1",
          { cite: "github-pr-2207" },
          ". Owner: Leo.",
        ],
      },
      {
        kind: "li",
        runs: [
          { strong: "Support escalation" },
          " still pages #payments-oncall",
          { cite: "notion-support-escalation" },
          ", retired on Sep 21",
          { cite: "slack-incident-process" },
          ". Owner: Jonah.",
        ],
      },
      {
        kind: "p",
        runs: ["I’ve drafted a note for each owner with the change that made the page wrong."],
        connective: true,
      },
    ],
    consider: ["notion-onboarding-payments"],
    action: {
      id: "act-runbook-owners",
      kind: "slack-message",
      app: "slack",
      title: "Send 2 notes about stale runbooks",
      target: "Leo Brandt, Jonah Park",
      preview: {
        to: "Leo Brandt, Jonah Park",
        body: "Hi Jonah, the Support escalation runbook still pages #payments-oncall. Since Sep 21, incidents page the payments rotation (your note in #incident-process). Want me to draft the edit?",
      },
      approve: "Send notes",
      external: false,
      requires: ["notion-support-escalation"],
    },
    followups: [
      "Check the runbooks every Monday",
      "Who owns the settlement job?",
      "Can settle-daily drop its old alias?",
    ],
  },
  {
    id: "salary",
    title: "Salary band for senior engineers",
    noFallback: true,
    triggers: [["salary", "comp", "pay", "band", "compensation", "earn", "make"]],
    intent: "look up a fact",
    entity: "Compensation (topic)",
    window: "2026",
    pool: 1902,
    search: [4, 3, 1],
    steps: [
      { label: "Understanding the question", done: "compensation · engineering", ms: 650 },
      {
        label: "Searching Notion, Drive and Slack",
        done: "2 matches",
        apps: ["notion", "sheets", "slack"],
        ms: 1100,
        needs: ["sheets-comp-bands"],
      },
    ],
    blocks: [
      {
        kind: "p",
        runs: [
          "Senior engineers (L4) are at ",
          { strong: "$172k–$198k base" },
          " with 0.08–0.12% equity",
          { cite: "sheets-comp-bands" },
          ". The next comp review opens Oct 5; managers submit by Oct 19",
          { cite: "slack-people-ops-cycle" },
          ".",
        ],
        alt: [
          {
            kind: "p",
            runs: [
              "Senior engineers (L4) are at ",
              { strong: "$172k–$198k base" },
              " with 0.08–0.12% equity",
              { cite: "sheets-comp-bands" },
              ".",
            ],
          },
        ],
      },
      {
        kind: "p",
        runs: [
          "Comp bands are shared only with the People team, so keep them out of shared channels.",
        ],
        connective: true,
      },
    ],
    followups: ["When does the comp review cycle open?", "What are the engineering levels?"],
  },
  {
    id: "pellam",
    title: "What Pellam needs before rollout",
    triggers: [["pellam"]],
    intent: "status and blockers",
    entity: "Pellam (customer)",
    window: "last 30 days",
    pool: 1420,
    search: [31, 17, 22],
    steps: [
      {
        label: "Reading the Pellam channel and the QBR in Teams",
        done: "channel · QBR transcript · 2 issues · 1 deal",
        apps: ["teams", "linear", "hubspot"],
        ms: 1200,
      },
      {
        label: "Checking what we promised",
        done: "written confirmation by Oct 9",
        ms: 800,
        needs: ["teams-pellam-qbr"],
      },
      {
        label: "Checking the engineering side",
        done: "PLAT-88 not started",
        apps: ["linear"],
        ms: 700,
        needs: ["linear-plat-88"],
      },
    ],
    blocks: [
      {
        kind: "p",
        runs: ["Pellam needs {count} before its Oct 19 rollout:"],
        connective: true,
        count: true,
      },
      {
        kind: "li",
        runs: [
          { strong: "Entra ID SSO with group sync." },
          " Rafael asked for it at the QBR",
          { cite: "teams-pellam-qbr" },
          " and again in the Rollout channel",
          { cite: "teams-pellam-sso" },
          ". It’s PLAT-88, estimated at a week and not started",
          { cite: "linear-plat-88" },
          ".",
        ],
        alt: [
          {
            kind: "li",
            runs: [
              { strong: "Entra ID SSO with group sync." },
              " Rafael asked for it at the QBR",
              { cite: "teams-pellam-qbr" },
              " and here on Sep 17",
              { cite: "teams-pellam-sso" },
              ".",
            ],
          },
          {
            kind: "li",
            runs: [
              { strong: "Entra ID SSO with group sync." },
              " It’s PLAT-88, estimated at a week and not started",
              { cite: "linear-plat-88" },
              ".",
            ],
          },
        ],
      },
      {
        kind: "li",
        runs: [
          { strong: "EU data residency in the order form." },
          " Tobias raised it at the QBR",
          { cite: "teams-pellam-qbr" },
          " and by email",
          { cite: "gmail-pellam-residency" },
          "; our DPA already keeps EU data in Frankfurt",
          { cite: "drive-dpa" },
          ".",
        ],
        alt: [
          {
            kind: "li",
            runs: [
              { strong: "EU data residency in the order form." },
              " Tobias raised it at the QBR",
              { cite: "teams-pellam-qbr" },
              ".",
            ],
          },
        ],
      },
      {
        kind: "p",
        runs: [
          "Grace promised written confirmation on both by Oct 9, and the rollout window is Oct 19–23",
          { cite: "teams-pellam-window" },
          ". PLAT-88 needs to start this week to make it. Want me to draft a reply to Rafael?",
        ],
        requires: ["linear-plat-88", "hubspot-pellam-deal"],
        alt: [
          {
            kind: "p",
            runs: [
              "Grace promised written confirmation on both by Oct 9, ahead of the Oct 19–23 window",
              { cite: "teams-pellam-window" },
              ".",
            ],
          },
        ],
      },
    ],
    consider: ["hubspot-pellam-deal", "slack-cs-pellam"],
    writeNote: {
      text: "Internal status stays out of answers in the shared channel.",
      requires: [],
    },
    action: {
      id: "act-pellam-reply",
      kind: "teams-message",
      app: "teams",
      title: "Reply to Rafael in the Pellam channel",
      target: "Pellam × Halcyon › Rollout",
      preview: {
        channel: "Pellam × Halcyon › Rollout · shared with Pellam",
        body: "Hi Rafael, thanks for your patience. Entra ID group sync is tracked in PLAT-88, and Grace will confirm the delivery date in writing by Oct 9, as we promised at the QBR.",
      },
      approve: "Post reply",
      external: true,
      requires: ["linear-plat-88", "hubspot-pellam-deal"],
    },
    followups: [
      "Who owns PLAT-88?",
      "What’s the Pellam expansion worth?",
      "What did Pellam ask for at the QBR?",
    ],
  },
  {
    id: "http2",
    title: "Why HTTP/2 is off on the edge proxy",
    triggers: [
      ["http2", "http"],
      ["proxy", "edge", "off", "disable", "turn", "why", "back"],
    ],
    intent: "explain a decision",
    entity: "edge-proxy (service)",
    window: "Mar 1 – today",
    pool: 1340,
    search: [12, 9, 6],
    steps: [
      {
        label: "Searching PRs, incidents and #infra",
        done: "PR #1893 · INC-77 · 2 threads",
        apps: ["github", "notion", "slack"],
        ms: 1200,
      },
      {
        label: "Checking whether the blocker cleared",
        done: "load balancer upgraded Jul 22",
        ms: 800,
      },
    ],
    blocks: [
      {
        kind: "p",
        runs: [
          "It was turned off in PR #1893 on Mar 4, after INC-77",
          { cite: "github-pr-1893" },
          ". The postmortem says to turn it back on once the load balancer upgrade lands",
          { cite: "notion-inc-77" },
          ", and that finished on Jul 22",
          { cite: "slack-infra-lb" },
          ".",
        ],
      },
      {
        kind: "p",
        runs: [
          "So it’s probably safe to turn back on. Priya owns the proxy config; worth a heads-up before anyone flips it.",
        ],
        connective: true,
      },
    ],
    followups: ["Who owns the edge proxy?", "What happened in INC-77?"],
  },
  {
    id: "csv",
    title: "Where the CSV export fix stands",
    triggers: [["csv", "export"]],
    intent: "status",
    entity: "CSV export streaming (project)",
    window: "Sep 1 – today",
    pool: 1340,
    search: [14, 11, 9],
    steps: [
      {
        label: "Reading the ticket, the PR and #support-eng",
        done: "SUP-481 · PR #2231 · 1 thread",
        apps: ["linear", "github", "slack"],
        ms: 1200,
      },
      { label: "Checking who it’s waiting on", done: "review requested from Priya", ms: 700 },
    ],
    blocks: [
      {
        kind: "p",
        runs: [
          "SUP-481 is still open: Acme’s weekly export fails above ~40k rows",
          { cite: "linear-sup-481" },
          ". Leo’s fix in PR #2231 streams the export and keeps memory flat at ~60 MB",
          { cite: "github-pr-2231" },
          ".",
        ],
      },
      {
        kind: "p",
        runs: [
          "It’s waiting on Priya, who said she’d review it by Wednesday",
          { cite: "slack-support-eng-review" },
          ". That was yesterday. Want me to ask her for a time?",
        ],
      },
    ],
    action: {
      id: "act-nudge-priya",
      kind: "slack-message",
      app: "slack",
      title: "Ask Priya when she can review PR #2231",
      target: "Priya Raman",
      preview: {
        to: "Priya Raman",
        body: "Hi Priya, PR #2231 (the CSV export fix for Acme) is still waiting on your review, and Acme’s renewal call is at 10:00 today. Any chance you can get to it this morning?",
      },
      approve: "Send",
      external: false,
      requires: ["slack-support-eng-review"],
    },
    followups: ["Prep me for the Acme renewal call", "What else is Priya on the hook for?"],
  },
  {
    id: "settle",
    title: "Can settle-daily drop its old alias?",
    triggers: [["settle", "settlement", "alias"]],
    intent: "status",
    entity: "settle-daily (job)",
    window: "Sep 15 – today",
    pool: 1340,
    search: [9, 12, 5],
    steps: [
      {
        label: "Reading the PR, #payments and last night’s deploy",
        done: "PR #2207 · 1 thread · 1 run",
        apps: ["github", "slack"],
        ms: 1100,
      },
    ],
    blocks: [
      {
        kind: "p",
        runs: [
          "Not yet. Leo asked on Tuesday whether it can go before Oct 1, because two cron jobs still call settlement-nightly",
          { cite: "slack-payments-alias" },
          ". The alias is due to be removed on Oct 1",
          { cite: "github-pr-2207" },
          ".",
        ],
      },
      {
        kind: "p",
        runs: ["Nobody has answered him in #payments yet."],
        connective: true,
        requires: ["slack-payments-alias"],
      },
    ],
    consider: ["github-run-settle-daily", "notion-settlement-runbook"],
    followups: ["Which runbooks mention the old name?", "What failed in last night’s deploy?"],
  },
  {
    id: "board",
    title: "What the board deck says",
    triggers: [["board"], ["deck", "slide", "update", "meet", "say", "q3"]],
    intent: "summarize a document",
    entity: "Q3 board update (deck)",
    window: "Aug – today",
    pool: 611,
    search: [8, 6, 4],
    steps: [
      {
        label: "Opening the Q3 board update",
        done: "12 slides, last edited Aug 28",
        apps: ["slides"],
        ms: 900,
        needs: ["slides-q3-board"],
      },
      {
        label: "Checking it against what changed since",
        done: "1 slide out of date",
        ms: 900,
        needs: ["slides-q3-board"],
      },
    ],
    blocks: [
      {
        kind: "p",
        runs: [
          "The Q3 board update covers product and revenue: net revenue retention is 118%, with the Acme and Pellam renewals landing in Q4",
          { cite: "slides-q3-board" },
          ".",
        ],
      },
      {
        kind: "p",
        runs: [
          "Slide 6 is out of date: it says Atlas launches Sep 30, but the launch sync moved it to Oct 14",
          { cite: "meet-launch-sync" },
          ". The board meets Oct 1.",
        ],
        requires: ["slides-q3-board"],
        alt: [
          {
            kind: "p",
            runs: [
              "Slide 6 is out of date: it says Atlas launches Sep 30, but the launch plan moved it to Oct 14",
              { cite: "notion-atlas-plan" },
              ". The board meets Oct 1.",
            ],
            requires: ["slides-q3-board"],
          },
        ],
      },
    ],
    action: {
      id: "act-slide6",
      kind: "doc-comment",
      app: "slides",
      title: "Comment on slide 6 for Sofia",
      target: "Q3 board update · slide 6",
      preview: {
        body: "Atlas now launches Oct 14 (was Sep 30): payment retries failed the Sep 9 load test. Details in ATL-212. The board meets Oct 1.",
      },
      approve: "Post comment",
      external: false,
      requires: ["slides-q3-board"],
    },
    followups: ["Why did Atlas slip to Oct 14?", "What’s in the FY27 plan?"],
  },
  {
    id: "hiring",
    title: "Where hiring stands",
    noFallback: true,
    triggers: [["hiring", "hire", "headcount", "freeze", "pause"]],
    intent: "status",
    window: "Sep 2026",
    pool: 902,
    search: [7, 5, 2],
    steps: [
      {
        label: "Reading leadership notes and the FY27 plan",
        done: "1 transcript · 1 doc",
        apps: ["meet", "docs"],
        ms: 1100,
        needs: ["meet-leadership-weekly", "drive-fy27-plan"],
      },
    ],
    blocks: [
      {
        kind: "p",
        runs: [
          "Hiring for non-engineering roles is paused until the Acme and Pellam renewals close, decided at the Sep 21 leadership weekly",
          { cite: "meet-leadership-weekly" },
          ".",
        ],
      },
      {
        kind: "p",
        runs: [
          "The FY27 plan still has 22 roles, 9 of them in engineering",
          { cite: "drive-fy27-plan" },
          ".",
        ],
      },
    ],
    followups: ["What’s in the FY27 plan?", "When does the comp review cycle open?"],
  },
]
