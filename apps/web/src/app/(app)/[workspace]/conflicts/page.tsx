import type { Metadata } from "next"

import { ConflictsView } from "@/components/app/knowledge/conflicts-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { connectedIds, peopleFor, readSession } from "@/lib/demo/session"
import { makeVisible, visibleConflicts } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Conflicts" }

export default async function ConflictsPage() {
  const { session, connections } = await readSession()
  const visible = makeVisible(connectedIds(connections))
  return (
    <ConflictsView
      conflicts={visibleConflicts(visible)}
      docs={docMetaFor("tom", peopleFor(session).tom.name)}
    />
  )
}
