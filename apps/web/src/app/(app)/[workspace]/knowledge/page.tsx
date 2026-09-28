import type { Metadata } from "next"

import { KnowledgeView } from "@/components/app/knowledge/knowledge-view"
import { readSession } from "@/lib/demo/session"
import { makeVisible, visibleEntities } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Projects & customers" }

export default async function KnowledgePage({ params }: PageProps<"/[workspace]/knowledge">) {
  const { workspace: slug } = await params
  const { connected } = await readSession(slug)
  const visible = makeVisible(connected)
  return <KnowledgeView entities={visibleEntities(visible)} />
}
