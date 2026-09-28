import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { OnboardingFlow } from "@/components/onboarding/flow"
import { connectedIds, readConnections } from "@/lib/demo/session"
import { getMe } from "@/lib/server/app"
import { landingPath } from "@/lib/server/seal"

export const metadata: Metadata = { title: "Set up Luno" }

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  const me = await getMe("/onboarding")
  const { new: another } = await searchParams
  // Onboarding creates someone’s first workspace; ?new=1 starts another one.
  if (me.workspaces.length && another !== "1") redirect(landingPath(me.workspaces[0].slug))
  return (
    <OnboardingFlow
      user={{ name: me.user.name, email: me.user.email }}
      initialConnected={connectedIds(await readConnections())}
    />
  )
}
