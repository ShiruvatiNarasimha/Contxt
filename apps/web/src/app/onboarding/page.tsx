import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { OnboardingFlow } from "@/components/onboarding/flow"
import { connectedIds, readSession } from "@/lib/demo/session"
import { landingPath } from "@/lib/demo/session-shared"

export const metadata: Metadata = { title: "Set up Luno" }

export default async function OnboardingPage() {
  const { session, workspace, connections } = await readSession()
  if (!session) redirect("/signup")
  if (workspace) redirect(landingPath(workspace.slug))
  return (
    <OnboardingFlow
      user={{ name: session.name, email: session.email }}
      initialConnected={connectedIds(connections)}
    />
  )
}
