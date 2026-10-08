import type { Metadata } from "next"

import { ConflictsView } from "@/components/app/knowledge/conflicts-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { peopleFor, readSession } from "@/lib/demo/session"
import { makeVisible, visibleConflicts } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Conflicts" }

export default async function ConflictsPage({ params }: PageProps<"/[workspace]/conflicts">) {
  const { workspace: slug } = await params
  const { session, connected } = await readSession(slug)
  const visible = makeVisible(connected)
  return (
    <ConflictsView
      conflicts={visibleConflicts(visible)}
      docs={docMetaFor("tom", peopleFor(session).tom.name)}
    />
  )
}
