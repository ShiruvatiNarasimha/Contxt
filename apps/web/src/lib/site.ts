// Single source of truth for brand strings. Rename the product here.
export const site = {
  name: "Luno",
  tagline: "Your company already knows the answer.",
  description:
    "Luno is shared memory for your company. It reads across Slack, email, docs, tickets and meetings, remembers who decided what and why, and answers — or acts — wherever your team already works.",
  // Blank means unset. Referenced literally so Next inlines it in client code.
  url: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
} as const
