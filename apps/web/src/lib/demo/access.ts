// The permission model, mirrored from each source (docs/architecture.md §8).
// Every document carries an ACL of principals; a person may see it iff one of
// their principals is on it. In a shared context, a source may be used only if
// *every* reader can open it.
import { directory, internalIds, type PersonId } from "./people"

export type GroupId =
  | "all"
  | "leadership"
  | "sales"
  | "deal-acme"
  | "people"
  | "people-ops"
  | "finance"
  | "pellam-shared"
  | "orbit-shared"

export type Principal = GroupId | `user:${PersonId}`

type Group = {
  label: string
  /** Where the membership comes from. */
  source: string
  kind: "workspace" | "channel" | "group" | "shared"
  members: PersonId[]
}

export const groups: Record<GroupId, Group> = {
  all: {
    label: "Everyone at Halcyon",
    source: "Workspace",
    kind: "workspace",
    members: internalIds,
  },
  leadership: {
    label: "Leadership",
    source: "Slack #leadership · Drive › Leadership",
    kind: "group",
    members: ["sofia", "tom", "ravi", "nadia"],
  },
  sales: {
    label: "Sales team",
    source: "HubSpot team · Drive › Sales",
    kind: "group",
    members: ["tom", "sofia", "marcus", "daniel", "aisha", "grace"],
  },
  "deal-acme": {
    label: "#deal-acme",
    source: "Slack private channel",
    kind: "channel",
    members: ["tom", "marcus", "dana"],
  },
  people: {
    label: "People team",
    source: "Drive › People",
    kind: "group",
    members: ["nadia", "tom", "sofia"],
  },
  "people-ops": {
    label: "#people-ops",
    source: "Slack private channel",
    kind: "channel",
    members: ["nadia", "tom"],
  },
  finance: {
    label: "Finance",
    source: "Drive › Finance",
    kind: "group",
    members: ["omar", "tom", "sofia"],
  },
  "pellam-shared": {
    label: "Pellam × Halcyon",
    source: "Microsoft Teams shared channel",
    kind: "shared",
    members: ["tom", "grace", "marcus", "priya", "rafael", "tobias"],
  },
  "orbit-shared": {
    label: "Orbit Freight × Halcyon",
    source: "Microsoft Teams shared channel",
    kind: "shared",
    members: ["grace", "daniel", "jonah", "ines"],
  },
}

export function principalsOf(id: PersonId): Principal[] {
  const out: Principal[] = [`user:${id}`]
  for (const [gid, group] of Object.entries(groups) as [GroupId, Group][]) {
    if (group.members.includes(id)) out.push(gid)
  }
  return out
}

export function canOpen(id: PersonId, acl: Principal[]) {
  const mine = principalsOf(id)
  return acl.some((p) => mine.includes(p))
}

/** The audience rule: a source may be used only if every reader can open it. */
export function openToAll(readers: PersonId[], acl: Principal[]) {
  return readers.every((r) => canOpen(r, acl))
}

export function blockedReaders(readers: PersonId[], acl: Principal[]) {
  return readers.filter((r) => !canOpen(r, acl))
}

export function groupsOf(id: PersonId) {
  return (Object.entries(groups) as [GroupId, Group][])
    .filter(([, g]) => g.members.includes(id))
    .map(([gid, g]) => ({ id: gid, ...g }))
}

/** Human description of an ACL: “#deal-acme · 3 people”. */
export function describeAcl(acl: Principal[], workspaceName = "Halcyon"): string {
  const labels = acl.map((p) => {
    if (p.startsWith("user:")) return directory[p.slice(5) as PersonId]?.name ?? p
    const g = groups[p as GroupId]
    return p === "all" ? `Everyone at ${workspaceName}` : g.label
  })
  const users = acl.filter((p) => p.startsWith("user:"))
  if (users.length === acl.length && users.length > 2) return `${users.length} people`
  return labels.join(" · ")
}

export function aclSize(acl: Principal[]) {
  const people = new Set<PersonId>()
  for (const p of acl) {
    if (p.startsWith("user:")) people.add(p.slice(5) as PersonId)
    else for (const id of groups[p as GroupId].members) people.add(id)
  }
  return people.size
}

// ── Audiences: who will read an answer ──────────────────────────────────────

export type AudienceId = "dm" | "launch-atlas" | "deal-acme" | "leadership" | "pellam-teams"

export type Audience = {
  id: AudienceId
  label: string
  surface: "web" | "slack" | "teams"
  detail: string
  members: PersonId[]
  /** People from outside the company in this conversation. */
  external: number
}

export const audiences: Record<Exclude<AudienceId, "dm">, Audience> = {
  "launch-atlas": {
    id: "launch-atlas",
    label: "#launch-atlas",
    surface: "slack",
    detail: "Slack · public channel · 18 people",
    members: [
      "tom",
      "sofia",
      "priya",
      "dana",
      "ravi",
      "elena",
      "marcus",
      "grace",
      "jonah",
      "leo",
      "kenji",
      "luis",
      "chloe",
      "daniel",
      "aisha",
      "felix",
      "omar",
      "sam",
    ],
    external: 0,
  },
  "deal-acme": {
    id: "deal-acme",
    label: "#deal-acme",
    surface: "slack",
    detail: "Slack · private channel · 3 people",
    members: ["tom", "marcus", "dana"],
    external: 0,
  },
  leadership: {
    id: "leadership",
    label: "#leadership",
    surface: "slack",
    detail: "Slack · private channel · 4 people",
    members: ["sofia", "tom", "ravi", "nadia"],
    external: 0,
  },
  "pellam-teams": {
    id: "pellam-teams",
    label: "Pellam × Halcyon",
    surface: "teams",
    detail: "Microsoft Teams · shared channel · 6 people, 2 from Pellam",
    members: ["tom", "grace", "marcus", "priya", "rafael", "tobias"],
    external: 2,
  },
}

export function readersFor(audience: AudienceId, asker: PersonId): PersonId[] {
  if (audience === "dm") return [asker]
  return audiences[audience].members
}

export function canPostTo(audience: AudienceId, asker: PersonId) {
  return audience === "dm" || audiences[audience].members.includes(asker)
}

// Share of the whole index each person can open. The index itself is fake;
// the numbers only need to agree with each other on every screen.
export const INDEX_TOTAL = 328_114

// Tom’s, Marcus’s, Priya’s and Sam’s shares match the landing page’s figures
// (1,284 / 1,211 / 1,340 / 1,106 of 1,902 sources about Atlas).
const openShare: Partial<Record<PersonId, number>> = {
  tom: 0.6751,
  sofia: 0.738,
  marcus: 0.6367,
  priya: 0.7046,
  sam: 0.5816,
  dana: 0.622,
  nadia: 0.661,
}

export function shareOpen(id: PersonId) {
  return openShare[id] ?? 0.6
}

export function openCount(id: PersonId) {
  return Math.round(INDEX_TOTAL * shareOpen(id))
}
