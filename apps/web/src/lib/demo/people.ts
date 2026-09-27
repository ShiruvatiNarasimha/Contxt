// Everyone in the Halcyon universe. The first eight match the landing page
// (components/marketing/demo-data.ts); the rest fill out a company of 124.
//
// `tom` is the signed-in seat: whoever signs in to the prototype takes Tom Becker’s
// place as COO and workspace owner, so their name replaces his wherever he appears.
import type { Person, Tone } from "@/components/marketing/demo-data"

export type PersonId =
  | "tom"
  | "sofia"
  | "priya"
  | "dana"
  | "marcus"
  | "jonah"
  | "leo"
  | "sam"
  | "nadia"
  | "ravi"
  | "elena"
  | "kenji"
  | "grace"
  | "omar"
  | "hannah"
  | "felix"
  | "chloe"
  | "daniel"
  | "aisha"
  | "luis"
  | "jordan"
  | "maya"
  | "rafael"
  | "tobias"
  | "ines"
  | "spoof"

export type Team =
  | "Leadership"
  | "Engineering"
  | "Product"
  | "Sales"
  | "Customer success"
  | "Support"
  | "Marketing"
  | "People"
  | "Finance"
  | "Legal"

export type WorkspaceRole = "owner" | "admin" | "member"

export type Member = Person & {
  id: PersonId
  email: string
  team: Team | null
  /** Company name for people outside Halcyon. */
  company?: string
  access: WorkspaceRole
  lastActive: string
  joined: string
  /** What Muse has learned they know about, from what they write and ship. */
  expertise?: string[]
}

function m(
  id: PersonId,
  name: string,
  role: string,
  tone: Tone,
  team: Team | null,
  extra: Partial<Member> = {},
): Member {
  const initials = name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
  const first = name.split(" ")[0].toLowerCase()
  return {
    id,
    name,
    initials,
    role,
    tone,
    team,
    email: `${first}@halcyon.io`,
    access: "member",
    lastActive: "2026-09-24T08:55",
    joined: "2023-02-01",
    ...extra,
  }
}

export const directory: Record<PersonId, Member> = {
  tom: m("tom", "Tom Becker", "COO", "sand", "Leadership", {
    access: "owner",
    joined: "2022-06-13",
    lastActive: "2026-09-24T09:12",
    expertise: ["Board reporting", "Pricing approvals", "Renewals"],
  }),
  sofia: m("sofia", "Sofia Alvarez", "CEO", "wheat", "Leadership", {
    access: "admin",
    joined: "2021-11-02",
    lastActive: "2026-09-24T08:40",
    expertise: ["Company strategy", "Board", "Launch decisions"],
  }),
  priya: m("priya", "Priya Raman", "Engineering lead, Payments", "sage", "Engineering", {
    joined: "2022-09-19",
    lastActive: "2026-09-24T09:05",
    expertise: ["Payment retries", "Durable queue", "Edge proxy", "Load testing"],
  }),
  dana: m("dana", "Dana Whitfield", "Head of Marketing", "rose", "Marketing", {
    joined: "2023-01-09",
    lastActive: "2026-09-24T08:31",
    expertise: ["Pricing page", "Launch comms", "Customer notes"],
  }),
  marcus: m("marcus", "Marcus Oyelaran", "Account executive", "slate", "Sales", {
    joined: "2023-04-17",
    lastActive: "2026-09-24T09:10",
    expertise: ["Acme", "Pellam", "Order forms"],
  }),
  jonah: m("jonah", "Jonah Park", "Support engineer", "sage", "Support", {
    joined: "2023-08-01",
    lastActive: "2026-09-24T08:58",
    expertise: ["CSV exports", "Incident process", "API rate limits"],
  }),
  leo: m("leo", "Leo Brandt", "Platform engineer", "slate", "Engineering", {
    joined: "2023-03-06",
    lastActive: "2026-09-24T08:47",
    expertise: ["settle-daily", "Refunds API", "Deploys"],
  }),
  sam: m("sam", "Sam Ortiz", "Support intern", "wheat", "Support", {
    joined: "2026-09-01",
    lastActive: "2026-09-24T08:47",
  }),
  nadia: m("nadia", "Nadia Okafor", "Head of People", "rose", "People", {
    access: "admin",
    joined: "2022-10-03",
    lastActive: "2026-09-23T17:20",
    expertise: ["Compensation", "Hiring", "Onboarding"],
  }),
  ravi: m("ravi", "Ravi Menon", "VP Engineering", "sand", "Engineering", {
    access: "admin",
    joined: "2022-02-14",
    lastActive: "2026-09-24T08:20",
    expertise: ["Infrastructure", "Load balancers", "Engineering levels"],
  }),
  elena: m("elena", "Elena Petrova", "Product manager, Payments", "wheat", "Product", {
    joined: "2023-06-12",
    lastActive: "2026-09-24T08:12",
    expertise: ["Atlas launch plan", "Rollouts"],
  }),
  kenji: m("kenji", "Kenji Watanabe", "Data engineer", "sage", "Engineering", {
    joined: "2024-01-15",
    lastActive: "2026-09-23T19:02",
    expertise: ["Load test harness", "Queue sizing"],
  }),
  grace: m("grace", "Grace Liu", "Customer success lead", "rose", "Customer success", {
    joined: "2023-05-22",
    lastActive: "2026-09-24T08:50",
    expertise: ["Pellam", "Orbit Freight", "Rollouts"],
  }),
  omar: m("omar", "Omar Haddad", "Finance lead", "slate", "Finance", {
    joined: "2023-02-27",
    lastActive: "2026-09-23T16:10",
    expertise: ["Invoicing", "Expenses"],
  }),
  hannah: m("hannah", "Hannah Schmidt", "Legal counsel", "sand", "Legal", {
    joined: "2024-03-04",
    lastActive: "2026-09-23T15:44",
    expertise: ["DPA", "Order forms", "Sub-processors"],
  }),
  felix: m("felix", "Felix Wagner", "Security engineer", "slate", "Engineering", {
    joined: "2023-10-09",
    lastActive: "2026-09-24T08:36",
    expertise: ["SSO & SCIM", "SOC 2", "Access reviews"],
  }),
  chloe: m("chloe", "Chloe Martin", "Support lead", "wheat", "Support", {
    joined: "2022-12-05",
    lastActive: "2026-09-24T08:44",
    expertise: ["Support SLAs", "Refund policy", "Macros"],
  }),
  daniel: m("daniel", "Daniel Kim", "Account executive", "sage", "Sales", {
    joined: "2024-02-19",
    lastActive: "2026-09-23T18:30",
    expertise: ["Orbit Freight", "Pipeline reviews"],
  }),
  aisha: m("aisha", "Aisha Bello", "Sales engineer", "rose", "Sales", {
    joined: "2024-05-06",
    lastActive: "2026-09-24T07:55",
    expertise: ["Security questionnaires", "SSO demos"],
  }),
  luis: m("luis", "Luis Moreno", "Product designer", "sand", "Product", {
    joined: "2024-07-01",
    lastActive: "2026-09-23T17:48",
  }),
  jordan: m("jordan", "Jordan Lee", "VP Operations, Acme", "slate", null, {
    email: "jordan@acme.com",
    company: "Acme",
  }),
  maya: m("maya", "Maya Chen", "Head of Procurement, Acme", "rose", null, {
    email: "maya.chen@acme.com",
    company: "Acme",
  }),
  rafael: m("rafael", "Rafael Souza", "IT director, Pellam", "sand", null, {
    email: "rafael.souza@pellam.com",
    company: "Pellam",
  }),
  tobias: m("tobias", "Tobias Keller", "Procurement, Pellam", "wheat", null, {
    email: "tobias.keller@pellam.com",
    company: "Pellam",
  }),
  ines: m("ines", "Inês Duarte", "Operations, Orbit Freight", "sage", null, {
    email: "ines@orbitfreight.com",
    company: "Orbit Freight",
  }),
  // The sender of the prompt-injection email: not a real Acme address.
  spoof: m("spoof", "Acme Accounts", "Unverified sender", "slate", null, {
    email: "accounts@acme-billing.co",
    company: "acme-billing.co",
  }),
}

export const internalIds = (Object.keys(directory) as PersonId[]).filter(
  (id) => !directory[id].company,
)

export const MEMBER_COUNT = 124

/** The people the prototype lets an admin preview Muse as. */
export const previewPersonas: PersonId[] = ["marcus", "priya", "sam"]

export type SessionUser = { name: string; email: string }

export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return "?"
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name
}

/** The directory with the signed-in person in Tom’s seat. */
export function directoryFor(user: SessionUser | null): Record<PersonId, Member> {
  if (!user) return directory
  return {
    ...directory,
    tom: {
      ...directory.tom,
      name: user.name,
      initials: initialsOf(user.name),
      email: user.email,
    },
  }
}
