import type { Metadata } from "next"

import { KnowledgeView } from "@/components/app/knowledge/knowledge-view"
import { connectedIds, readSession } from "@/lib/demo/session"
import { makeVisible, visibleEntities } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Projects & customers" }

export default async function KnowledgePage() {
  const { connections } = await readSession()
  const visible = makeVisible(connectedIds(connections))
  return <KnowledgeView entities={visibleEntities(visible)} />
}
