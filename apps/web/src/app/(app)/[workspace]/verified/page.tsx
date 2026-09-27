import type { Metadata } from "next"

import { VerifiedView } from "@/components/app/knowledge/verified-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { verifiedAnswers } from "@/lib/demo/knowledge"
import { connectedIds, peopleFor, readSession } from "@/lib/demo/session"
import { makeVisible } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Verified answers" }

export default async function VerifiedPage() {
  const { session, connections } = await readSession()
  const visible = makeVisible(connectedIds(connections))
  return (
    <VerifiedView
      seeded={verifiedAnswers.filter((v) => v.sources.every(visible))}
      docs={docMetaFor("tom", peopleFor(session).tom.name)}
    />
  )
}
