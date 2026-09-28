import type { Metadata } from "next"

import { VerifiedView } from "@/components/app/knowledge/verified-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { verifiedAnswers } from "@/lib/demo/knowledge"
import { peopleFor, readSession } from "@/lib/demo/session"
import { makeVisible } from "@/lib/demo/visible"

export const metadata: Metadata = { title: "Verified answers" }

export default async function VerifiedPage({ params }: PageProps<"/[workspace]/verified">) {
  const { workspace: slug } = await params
  const { session, connected } = await readSession(slug)
  const visible = makeVisible(connected)
  return (
    <VerifiedView
      seeded={verifiedAnswers.filter((v) => v.sources.every(visible))}
      docs={docMetaFor("tom", peopleFor(session).tom.name)}
    />
  )
}
