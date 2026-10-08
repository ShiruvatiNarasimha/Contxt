// The connector catalog. Each connector reads from one or more apps (Google Workspace
// covers Gmail, Drive, Calendar and Meet). Everything a connector “syncs” in the
// prototype is fixed demo data; the shapes follow docs/architecture.md §6.2 and §9.

export type ConnectorId =
  | "slack"
  | "google"
  | "teams"
  | "notion"
  | "linear"
  | "github"
  | "hubspot"
  | "jira"
  | "outlook"
  | "sharepoint"
  | "confluence"
  | "salesforce"
  | "zoom"
  | "zendesk"
  | "intercom"
  | "asana"

/** The app a document came from; drives its icon. */
export type AppId =
  | "slack"
  | "teams"
  | "gmail"
  | "drive"
  | "docs"
  | "sheets"
  | "slides"
  | "calendar"
  | "meet"
  | "notion"
  | "linear"
  | "github"
  | "hubspot"

export const appConnector: Record<AppId, ConnectorId> = {
  slack: "slack",
  teams: "teams",
  gmail: "google",
  drive: "google",
  docs: "google",
  sheets: "google",
  slides: "google",
  calendar: "google",
  meet: "google",
  notion: "notion",
  linear: "linear",
  github: "github",
  hubspot: "hubspot",
}

export const appName: Record<AppId, string> = {
  slack: "Slack",
  teams: "Microsoft Teams",
  gmail: "Gmail",
  drive: "Google Drive",
  docs: "Google Docs",
  sheets: "Google Sheets",
  slides: "Google Slides",
  calendar: "Google Calendar",
  meet: "Google Meet",
  notion: "Notion",
  linear: "Linear",
  github: "GitHub",
  hubspot: "HubSpot",
}

export type Category =
  "Communication" | "Docs & knowledge" | "Engineering" | "Customers" | "Meetings"

export type Stream = {
  name: string
  detail: string
  count: number
  unit: string
  /** Excluded streams are never fetched. */
  state: "synced" | "syncing" | "excluded" | "never"
  last?: string
  note?: string
}

export type Scope = { label: string; detail?: string }

export type Connector = {
  id: ConnectorId
  name: string
  vendor: string
  category: Category
  blurb: string
  /** What Luno reads, in plain words. */
  reads: string[]
  /** How the source’s permissions become Luno’s (architecture.md §8.1). */
  permissions: string
  consent: "slack" | "google" | "microsoft" | "generic"
  scopes: Scope[]
  apps?: AppId[]
  /** Luno can also answer and deliver briefs inside this tool. */
  surface?: boolean
  /** Luno can propose actions here. */
  actions?: string[]
  documents: number
  unit: string
  /** One word for tight spaces. */
  short?: string
  /** Freshness: webhooks where the source offers them, polling otherwise. */
  sync: "webhooks" | "polling"
  lag: string
  streams: Stream[]
  /** Offered in onboarding. */
  recommended?: boolean
  /** Only in the catalog; connecting shows a waitlist note. */
  comingSoon?: boolean
}

export const connectors: Connector[] = [
  {
    id: "slack",
    name: "Slack",
    vendor: "Slack Technologies",
    category: "Communication",
    blurb: "Channels and threads. Luno answers when you mention it.",
    reads: [
      "Channels Luno is added to, public or private",
      "Threads, edits and deletions",
      "People’s names and emails, to match them to Luno accounts",
    ],
    permissions:
      "Each channel becomes a group with its exact membership: what’s said there is open to the people in it, and answers in a channel use only what everyone there can open. Direct messages between people are never read.",
    consent: "slack",
    scopes: [
      {
        label: "View messages and other content",
        detail: "in channels Luno is added to",
      },
      { label: "View basic information about channels", detail: "names, topics, members" },
      { label: "View people in the workspace", detail: "names and email addresses" },
      { label: "Send messages as @Luno", detail: "only in threads where it’s mentioned" },
    ],
    surface: true,
    actions: ["Post a message", "Reply in a thread"],
    documents: 212_480,
    unit: "threads",
    sync: "webhooks",
    lag: "42 s",
    recommended: true,
    streams: [
      {
        name: "#general",
        detail: "Public · 124 members",
        count: 18_204,
        unit: "threads",
        state: "synced",
        last: "2026-09-24T08:02",
      },
      {
        name: "#launch-atlas",
        detail: "Public · 18 members",
        count: 1_146,
        unit: "threads",
        state: "synced",
        last: "2026-09-24T08:51",
      },
      {
        name: "#eng-atlas",
        detail: "Public · 9 members",
        count: 2_318,
        unit: "threads",
        state: "synced",
        last: "2026-09-23T18:40",
      },
      {
        name: "#payments",
        detail: "Public · 42 members",
        count: 9_860,
        unit: "threads",
        state: "synced",
        last: "2026-09-24T07:44",
      },
      {
        name: "#support",
        detail: "Public · 31 members",
        count: 24_412,
        unit: "threads",
        state: "synced",
        last: "2026-09-24T08:47",
      },
      {
        name: "#incident-process",
        detail: "Public · 56 members",
        count: 812,
        unit: "threads",
        state: "synced",
        last: "2026-09-21T10:00",
      },
      {
        name: "#deal-acme",
        detail: "Private · 3 members",
        count: 214,
        unit: "threads",
        state: "synced",
        last: "2026-09-23T16:02",
      },
      {
        name: "#leadership",
        detail: "Private · 4 members",
        count: 1_902,
        unit: "threads",
        state: "synced",
        last: "2026-09-23T19:15",
      },
      {
        name: "#people-ops",
        detail: "Private · 2 members",
        count: 0,
        unit: "threads",
        state: "excluded",
        note: "Excluded by Nadia Okafor",
      },
      {
        name: "Direct messages",
        detail: "Between people",
        count: 0,
        unit: "",
        state: "never",
        note: "Never read",
      },
    ],
  },
  {
    id: "google",
    name: "Google Workspace",
    vendor: "Google",
    category: "Communication",
    blurb: "Gmail, Drive, Calendar and Meet transcripts.",
    reads: [
      "Gmail threads (private to each mailbox)",
      "Drive files as shared",
      "Calendar events",
      "Meet transcripts",
    ],
    permissions:
      "Email stays private to its mailbox owner. Drive mirrors each file’s sharing exactly; “anyone with the link” never widens access. Meeting transcripts are visible to attendees.",
    consent: "google",
    apps: ["gmail", "drive", "docs", "sheets", "slides", "calendar", "meet"],
    scopes: [
      { label: "Read your email messages and settings", detail: "gmail.readonly" },
      { label: "See all your Google Drive files", detail: "drive.readonly" },
      { label: "View your calendars", detail: "calendar.readonly" },
      { label: "See your primary Google Account email address" },
    ],
    actions: ["Draft an email", "Comment on a doc or slide", "Propose a calendar invite"],
    documents: 101_968,
    unit: "files, threads and events",
    short: "items",
    sync: "webhooks",
    lag: "2.4 min",
    recommended: true,
    streams: [
      {
        name: "Gmail",
        detail: "118 of 124 mailboxes",
        count: 61_245,
        unit: "threads",
        state: "synced",
        last: "2026-09-24T09:04",
      },
      {
        name: "Drive › Sales",
        detail: "Shared drive",
        count: 4_812,
        unit: "files",
        state: "synced",
        last: "2026-09-22T16:40",
      },
      {
        name: "Drive › Leadership",
        detail: "Shared drive",
        count: 611,
        unit: "files",
        state: "synced",
        last: "2026-09-10T20:12",
      },
      {
        name: "Drive › Engineering",
        detail: "Shared drive",
        count: 9_406,
        unit: "files",
        state: "synced",
        last: "2026-09-23T13:18",
      },
      {
        name: "Drive › People",
        detail: "Shared drive",
        count: 1_204,
        unit: "files",
        state: "synced",
        last: "2026-09-08T11:00",
      },
      {
        name: "Drive › Legal",
        detail: "Shared drive",
        count: 0,
        unit: "files",
        state: "excluded",
        note: "Excluded at setup",
      },
      {
        name: "Calendar",
        detail: "124 calendars",
        count: 22_784,
        unit: "events",
        state: "synced",
        last: "2026-09-24T09:00",
      },
      {
        name: "Meet transcripts",
        detail: "Recorded meetings",
        count: 1_906,
        unit: "transcripts",
        state: "synced",
        last: "2026-09-23T17:05",
      },
    ],
  },
  {
    id: "teams",
    name: "Microsoft Teams",
    vendor: "Microsoft",
    category: "Communication",
    blurb:
      "Channels, shared channels with customers, and meeting transcripts. Luno answers in Teams too.",
    reads: [
      "Team channels and replies",
      "Shared channels with other companies",
      "Channel meeting transcripts",
    ],
    permissions:
      "Each channel keeps its exact membership, including people from other companies in shared channels. In a shared channel Luno only answers from what everyone there — the customer included — can already see.",
    consent: "microsoft",
    scopes: [
      {
        label: "Read the names and descriptions of teams and channels",
        detail: "Channel.ReadBasic.All",
      },
      { label: "Read all channel messages", detail: "ChannelMessage.Read.All" },
      { label: "Read online meeting transcripts", detail: "OnlineMeetingTranscript.Read.All" },
      { label: "Read all users’ basic profiles", detail: "User.ReadBasic.All" },
      { label: "Send messages as the Luno app", detail: "Teams bot, only when @mentioned" },
    ],
    surface: true,
    actions: ["Post in a channel", "Reply to a thread"],
    documents: 18_406,
    unit: "messages and transcripts",
    sync: "webhooks",
    lag: "1.8 min",
    recommended: true,
    streams: [
      {
        name: "Pellam × Halcyon › Rollout",
        detail: "Shared · 6 people, 2 from Pellam",
        count: 1_284,
        unit: "messages",
        state: "synced",
        last: "2026-09-22T09:30",
      },
      {
        name: "Pellam × Halcyon › General",
        detail: "Shared · 6 people, 2 from Pellam",
        count: 3_402,
        unit: "messages",
        state: "synced",
        last: "2026-09-21T16:10",
      },
      {
        name: "Orbit Freight × Halcyon › Support",
        detail: "Shared · 4 people, 1 from Orbit Freight",
        count: 2_117,
        unit: "messages",
        state: "synced",
        last: "2026-09-18T11:32",
      },
      {
        name: "Halcyon › Partnerships",
        detail: "Standard · 11 people",
        count: 9_808,
        unit: "messages",
        state: "synced",
        last: "2026-09-23T12:05",
      },
      {
        name: "Channel meeting transcripts",
        detail: "Teams meetings in channels",
        count: 1_795,
        unit: "transcripts",
        state: "synced",
        last: "2026-09-15T17:02",
      },
      {
        name: "1:1 and group chats",
        detail: "Between people",
        count: 0,
        unit: "",
        state: "never",
        note: "Never read",
      },
    ],
  },
  {
    id: "linear",
    name: "Linear",
    vendor: "Linear",
    category: "Engineering",
    blurb: "Issues, projects and comments across every team.",
    reads: ["Issues and comments", "Projects and cycles", "Status changes as facts"],
    permissions: "Team issues follow team membership; private issues keep their explicit list.",
    consent: "generic",
    scopes: [
      { label: "Read issues, projects and comments" },
      { label: "Create issues", detail: "only after approval, or by a rule you set" },
    ],
    actions: ["Create an issue", "Comment on an issue"],
    documents: 9_604,
    unit: "issues",
    sync: "webhooks",
    lag: "38 s",
    recommended: true,
    streams: [
      {
        name: "Payments · ATL",
        detail: "Team",
        count: 2_812,
        unit: "issues",
        state: "synced",
        last: "2026-09-23T14:21",
      },
      {
        name: "Support · SUP",
        detail: "Team",
        count: 4_106,
        unit: "issues",
        state: "synced",
        last: "2026-09-24T08:49",
      },
      {
        name: "Platform · PLAT",
        detail: "Team",
        count: 1_844,
        unit: "issues",
        state: "synced",
        last: "2026-09-18T10:12",
      },
      {
        name: "Infra · INFRA",
        detail: "Team",
        count: 842,
        unit: "issues",
        state: "synced",
        last: "2026-09-02T09:30",
      },
    ],
  },
  {
    id: "github",
    name: "GitHub",
    vendor: "GitHub",
    category: "Engineering",
    blurb: "Pull requests, reviews and deploys.",
    reads: ["Pull requests and reviews", "Commit messages", "Workflow runs"],
    permissions: "Repository access follows GitHub teams and collaborators.",
    consent: "generic",
    scopes: [
      { label: "Read pull requests, issues and workflow runs" },
      { label: "Read organization members and teams" },
    ],
    actions: ["Comment on a pull request"],
    documents: 4_118,
    unit: "pull requests",
    short: "PRs",
    sync: "webhooks",
    lag: "51 s",
    recommended: true,
    streams: [
      {
        name: "halcyon/app",
        detail: "Private repo",
        count: 1_902,
        unit: "PRs",
        state: "synced",
        last: "2026-09-21T14:05",
      },
      {
        name: "halcyon/payments",
        detail: "Private repo",
        count: 1_311,
        unit: "PRs",
        state: "synced",
        last: "2026-09-23T15:30",
      },
      {
        name: "halcyon/edge-proxy",
        detail: "Private repo",
        count: 204,
        unit: "PRs",
        state: "synced",
        last: "2026-07-22T17:40",
      },
      {
        name: "halcyon/infra",
        detail: "Private repo",
        count: 701,
        unit: "PRs",
        state: "synced",
        last: "2026-09-23T19:02",
      },
    ],
  },
  {
    id: "notion",
    name: "Notion",
    vendor: "Notion Labs",
    category: "Docs & knowledge",
    blurb: "Pages, runbooks and wikis, with their history.",
    reads: ["Pages and databases", "Page history", "Comments"],
    permissions: "Page permissions, inherited from the parent unless a page overrides them.",
    consent: "generic",
    scopes: [
      { label: "Read content in the pages you share with Luno" },
      { label: "Read user information, including email addresses" },
    ],
    actions: ["Comment on a page"],
    documents: 3_870,
    unit: "pages",
    sync: "polling",
    lag: "4.2 min",
    recommended: true,
    streams: [
      {
        name: "Engineering",
        detail: "Teamspace",
        count: 1_204,
        unit: "pages",
        state: "synced",
        last: "2026-09-11T17:05",
      },
      {
        name: "Runbooks",
        detail: "Teamspace",
        count: 38,
        unit: "pages",
        state: "synced",
        last: "2026-08-12T10:40",
      },
      {
        name: "Support",
        detail: "Teamspace",
        count: 602,
        unit: "pages",
        state: "synced",
        last: "2026-09-15T12:00",
      },
      {
        name: "Marketing",
        detail: "Teamspace",
        count: 488,
        unit: "pages",
        state: "synced",
        last: "2026-09-03T12:00",
      },
      {
        name: "Handbook",
        detail: "Teamspace",
        count: 311,
        unit: "pages",
        state: "synced",
        last: "2026-09-01T09:00",
      },
    ],
  },
  {
    id: "hubspot",
    name: "HubSpot",
    vendor: "HubSpot",
    category: "Customers",
    blurb: "Deals, companies, contacts and notes.",
    reads: ["Deals and their stages", "Companies and contacts", "Notes and logged calls"],
    permissions: "Object owner plus team visibility, as set in HubSpot.",
    consent: "generic",
    scopes: [
      { label: "Read deals, companies, contacts and notes" },
      { label: "Create notes", detail: "only after approval, or by a rule you set" },
    ],
    actions: ["Add a note to a deal"],
    documents: 2_212,
    unit: "records",
    sync: "polling",
    lag: "6.5 min",
    recommended: true,
    streams: [
      {
        name: "Deals",
        detail: "Pipeline: New business, Renewals",
        count: 412,
        unit: "deals",
        state: "synced",
        last: "2026-09-23T11:15",
      },
      {
        name: "Companies",
        detail: "",
        count: 388,
        unit: "companies",
        state: "synced",
        last: "2026-09-22T09:00",
      },
      {
        name: "Contacts",
        detail: "",
        count: 1_412,
        unit: "contacts",
        state: "synced",
        last: "2026-09-23T10:44",
      },
    ],
  },
  {
    id: "jira",
    name: "Jira",
    vendor: "Atlassian",
    category: "Engineering",
    blurb: "Issues, epics and comments.",
    reads: ["Issues and comments", "Epics and sprints"],
    permissions: "Project permissions and issue security levels.",
    consent: "generic",
    scopes: [{ label: "Read Jira issues and comments" }],
    documents: 0,
    unit: "issues",
    sync: "webhooks",
    lag: "—",
    streams: [],
  },
  {
    id: "outlook",
    name: "Outlook",
    vendor: "Microsoft",
    category: "Communication",
    blurb: "Mail and calendars from Microsoft 365.",
    reads: ["Mail (private to each mailbox)", "Calendar events"],
    permissions: "Mail stays private to its mailbox owner.",
    consent: "microsoft",
    scopes: [
      { label: "Read user mail", detail: "Mail.Read" },
      { label: "Read user calendars", detail: "Calendars.Read" },
    ],
    documents: 0,
    unit: "threads",
    sync: "webhooks",
    lag: "—",
    streams: [],
  },
  {
    id: "sharepoint",
    name: "SharePoint & OneDrive",
    vendor: "Microsoft",
    category: "Docs & knowledge",
    blurb: "Sites, document libraries and files.",
    reads: ["Files in sites and libraries", "OneDrive files as shared"],
    permissions: "Mirrors site, library and file permissions exactly.",
    consent: "microsoft",
    scopes: [
      { label: "Read items in all site collections", detail: "Sites.Read.All" },
      { label: "Read files", detail: "Files.Read.All" },
    ],
    documents: 0,
    unit: "files",
    sync: "webhooks",
    lag: "—",
    streams: [],
  },
  {
    id: "confluence",
    name: "Confluence",
    vendor: "Atlassian",
    category: "Docs & knowledge",
    blurb: "Spaces, pages and comments.",
    reads: ["Pages and blog posts", "Comments"],
    permissions: "Space and page restrictions.",
    consent: "generic",
    scopes: [{ label: "Read Confluence content" }],
    documents: 0,
    unit: "pages",
    sync: "polling",
    lag: "—",
    streams: [],
  },
  {
    id: "salesforce",
    name: "Salesforce",
    vendor: "Salesforce",
    category: "Customers",
    blurb: "Accounts, opportunities and activity.",
    reads: ["Accounts and opportunities", "Activity history"],
    permissions: "Sharing rules and role hierarchy.",
    consent: "generic",
    scopes: [{ label: "Access and manage your data (read-only)" }],
    documents: 0,
    unit: "records",
    sync: "polling",
    lag: "—",
    streams: [],
  },
  {
    id: "zoom",
    name: "Zoom",
    vendor: "Zoom",
    category: "Meetings",
    blurb: "Cloud recording transcripts.",
    reads: ["Meeting transcripts"],
    permissions: "Visible to meeting participants.",
    consent: "generic",
    scopes: [{ label: "View your cloud recordings and transcripts" }],
    documents: 0,
    unit: "transcripts",
    sync: "webhooks",
    lag: "—",
    streams: [],
  },
  {
    id: "zendesk",
    name: "Zendesk",
    vendor: "Zendesk",
    category: "Customers",
    blurb: "Tickets and macros.",
    reads: ["Tickets and comments", "Macros and help center articles"],
    permissions: "Group and organization access.",
    consent: "generic",
    scopes: [{ label: "Read tickets, users and help center content" }],
    documents: 0,
    unit: "tickets",
    sync: "webhooks",
    lag: "—",
    streams: [],
  },
  {
    id: "intercom",
    name: "Intercom",
    vendor: "Intercom",
    category: "Customers",
    blurb: "Conversations and help articles.",
    reads: ["Conversations", "Help center articles"],
    permissions: "Team inbox access.",
    consent: "generic",
    scopes: [{ label: "Read conversations and articles" }],
    documents: 0,
    unit: "conversations",
    sync: "webhooks",
    lag: "—",
    streams: [],
    comingSoon: true,
  },
  {
    id: "asana",
    name: "Asana",
    vendor: "Asana",
    category: "Engineering",
    blurb: "Tasks, projects and comments.",
    reads: ["Tasks and comments", "Projects"],
    permissions: "Project membership.",
    consent: "generic",
    scopes: [{ label: "Read tasks and projects" }],
    documents: 0,
    unit: "tasks",
    sync: "webhooks",
    lag: "—",
    streams: [],
    comingSoon: true,
  },
]

export const connectorById = Object.fromEntries(connectors.map((c) => [c.id, c])) as Record<
  ConnectorId,
  Connector
>

/** Tools Halcyon actually uses: connecting these brings their data in. */
export function isConnectorId(id: string): id is ConnectorId {
  return Object.hasOwn(connectorById, id)
}

export const halcyonTools: ConnectorId[] = [
  "slack",
  "google",
  "teams",
  "linear",
  "github",
  "notion",
  "hubspot",
]

export const categories: Category[] = [
  "Communication",
  "Docs & knowledge",
  "Engineering",
  "Customers",
  "Meetings",
]
