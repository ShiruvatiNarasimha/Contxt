export const navItems = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#surfaces", label: "Where it works" },
  { href: "#security", label: "Security" },
  { href: "#faq", label: "FAQ" },
] as const

export type NavItem = (typeof navItems)[number]
