import type { Metadata } from "next"
import { Suspense } from "react"

import { ConnectionsView } from "@/components/app/connections/connections-view"
import { getExclusions } from "@/lib/server/app"

export const metadata: Metadata = { title: "Connections" }

export default async function ConnectionsPage({ params }: PageProps<"/[workspace]/connections">) {
  const { workspace } = await params
  const exclusions = await getExclusions(workspace)
  return (
    <Suspense>
      <ConnectionsView exclusions={exclusions.length} />
    </Suspense>
  )
}
