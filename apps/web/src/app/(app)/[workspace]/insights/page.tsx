import type { Metadata } from "next"

import { InsightsView } from "@/components/app/insights/insights-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { peopleFor, readSession } from "@/lib/demo/session"

export const metadata: Metadata = { title: "Insights" }

export default async function InsightsPage({ params }: PageProps<"/[workspace]/insights">) {
  const { workspace: slug } = await params
  const { session } = await readSession(slug)
  return <InsightsView docs={docMetaFor("tom", peopleFor(session).tom.name)} />
}
