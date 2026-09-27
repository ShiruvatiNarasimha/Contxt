import type { Metadata } from "next"

import { AskView } from "@/components/app/ask/ask-view"
import { previewPersonas, type PersonId } from "@/lib/demo/people"

export const metadata: Metadata = { title: "Ask Muse" }

export default async function AskPage({ searchParams }: PageProps<"/[workspace]/ask">) {
  const { q, as } = await searchParams
  const viewAs =
    typeof as === "string" && previewPersonas.includes(as as PersonId) ? (as as PersonId) : null
  return (
    <AskView
      initialQuestion={typeof q === "string" ? q.slice(0, 500) : undefined}
      initialViewAs={viewAs}
    />
  )
}
