import type { Metadata } from "next"

import { BriefsView } from "@/components/app/briefs/briefs-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { commitments } from "@/lib/demo/knowledge"
import { connectedIds, peopleFor, readSession } from "@/lib/demo/session"
import { makeVisible } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Briefs" }

export default async function BriefsPage() {
  const { session, connections } = await readSession()
  const visible = makeVisible(connectedIds(connections))
  return (
    <BriefsView
      commitments={commitments.filter((c) => visible(c.source))}
      docs={docMetaFor("tom", peopleFor(session).tom.name)}
    />
  )
}
