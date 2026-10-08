import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { OnboardingFlow } from "@/components/onboarding/flow"
import { getMe } from "@/lib/server/app"
import { landingPath } from "@/lib/server/seal"

export const metadata: Metadata = { title: "Set up Luno" }

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  const me = await getMe("/onboarding")
  const { new: another, workspace: slug } = await searchParams
  // Setup that created its workspace and hasn’t finished picks up where it stopped.
  const unfinished = me.workspaces.find(
    (w) => w.slug === slug && w.onboarded_at == null && w.role !== "member",
  )
  // Onboarding creates someone’s first workspace; ?new=1 starts another one.
  if (!unfinished && me.workspaces.length && another !== "1") {
    redirect(landingPath(me.workspaces[0].slug))
  }
  return (
    <OnboardingFlow
      user={{ name: me.user.name, email: me.user.email }}
      resume={
        unfinished
          ? { slug: unfinished.slug, name: unfinished.name, sampleData: unfinished.sample_data }
          : null
      }
    />
  )
}
