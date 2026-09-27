import type { Metadata } from "next"

import { DecisionsView } from "@/components/app/knowledge/decisions-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { connectedIds, peopleFor, readSession } from "@/lib/demo/session"
import { makeVisible, visibleDecisions } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Decisions" }

export default async function DecisionsPage() {
  const { session, connections } = await readSession()
  const visible = makeVisible(connectedIds(connections))
  return (
    <DecisionsView
      decisions={visibleDecisions(visible)}
      docs={docMetaFor("tom", peopleFor(session).tom.name)}
    />
  )
}
