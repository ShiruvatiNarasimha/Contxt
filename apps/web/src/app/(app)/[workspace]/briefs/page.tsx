import type { Metadata } from "next"

import { BriefsView } from "@/components/app/briefs/briefs-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { commitments } from "@/lib/demo/knowledge"
import { peopleFor, readSession } from "@/lib/demo/session"
import { makeVisible } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Briefs" }

export default async function BriefsPage({ params }: PageProps<"/[workspace]/briefs">) {
  const { workspace: slug } = await params
  const { session, connected } = await readSession(slug)
  const visible = makeVisible(connected)
  return (
    <BriefsView
      commitments={commitments.filter((c) => visible(c.source))}
      docs={docMetaFor("tom", peopleFor(session).tom.name)}
    />
  )
}
