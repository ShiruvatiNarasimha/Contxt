import type { Metadata } from "next"
import { Suspense } from "react"

import { ActionsView } from "@/components/app/actions/actions-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { peopleFor, readSession } from "@/lib/demo/session"

export const metadata: Metadata = { title: "Actions" }

export default async function ActionsPage() {
  const { session } = await readSession()
  const docs = docMetaFor("tom", peopleFor(session).tom.name)
  return (
    <Suspense>
      <ActionsView docs={docs} />
    </Suspense>
  )
}
