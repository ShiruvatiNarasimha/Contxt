import {
  BadgeCheckIcon,
  ChartNoAxesColumnIcon,
  CircleCheckBigIcon,
  HouseIcon,
  LibraryIcon,
  MessageSquareTextIcon,
  PlugIcon,
  ScaleIcon,
  SearchIcon,
  SettingsIcon,
  SplitIcon,
  SunriseIcon,
  type LucideIcon,
} from "lucide-react"

export type NavItem = {
  href: string
  label: string
  icon: LucideIcon
  badge?: "actions" | "conflicts"
}

export const primaryNav: NavItem[] = [
  { href: "", label: "Home", icon: HouseIcon },
  { href: "/ask", label: "Ask Luno", icon: MessageSquareTextIcon },
  { href: "/search", label: "Search", icon: SearchIcon },
  { href: "/briefs", label: "Briefs", icon: SunriseIcon },
  { href: "/actions", label: "Actions", icon: CircleCheckBigIcon, badge: "actions" },
]

export const knowledgeNav: NavItem[] = [
  { href: "/knowledge", label: "Projects & customers", icon: LibraryIcon },
  { href: "/decisions", label: "Decisions", icon: ScaleIcon },
  { href: "/conflicts", label: "Conflicts", icon: SplitIcon, badge: "conflicts" },
  { href: "/verified", label: "Verified answers", icon: BadgeCheckIcon },
]

export const workspaceNav: NavItem[] = [
  { href: "/connections", label: "Connections", icon: PlugIcon },
  { href: "/insights", label: "Insights", icon: ChartNoAxesColumnIcon },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
]

export const SECTION_TITLES: Record<string, string> = {
  "": "Home",
  ask: "Ask Luno",
  search: "Search",
  briefs: "Briefs",
  actions: "Actions",
  knowledge: "Projects & customers",
  decisions: "Decisions",
  conflicts: "Conflicts",
  verified: "Verified answers",
  connections: "Connections",
  insights: "Insights",
  settings: "Settings",
  members: "Members",
  access: "Access",
  privacy: "Privacy & data",
  policies: "Action policies",
  audit: "Audit log",
  api: "API & MCP",
  billing: "Plan & billing",
}
