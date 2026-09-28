import type { Metadata } from "next"

import { DecisionsView } from "@/components/app/knowledge/decisions-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { peopleFor, readSession } from "@/lib/demo/session"
import { makeVisible, visibleDecisions } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Decisions" }

export default async function DecisionsPage({ params }: PageProps<"/[workspace]/decisions">) {
  const { workspace: slug } = await params
  const { session, connected } = await readSession(slug)
  const visible = makeVisible(connected)
  return (
    <DecisionsView
      decisions={visibleDecisions(visible)}
      docs={docMetaFor("tom", peopleFor(session).tom.name)}
    />
  )
}
