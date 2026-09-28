import type { Metadata } from "next"

import { AskView } from "@/components/app/ask/ask-view"
import { getAudiences } from "@/lib/server/app"

export const metadata: Metadata = { title: "Ask Luno" }

export default async function AskPage({ params, searchParams }: PageProps<"/[workspace]/ask">) {
  const { workspace } = await params
  const { q, as } = await searchParams
  const choices = await getAudiences(workspace)
  // ?as=<person> previews as someone from the directory (admins only get the list).
  const viewAs = typeof as === "string" && choices.people.some((p) => p.id === as) ? as : null
  return (
    <AskView
      choices={choices}
      initialQuestion={typeof q === "string" ? q.slice(0, 500) : undefined}
      initialViewAs={viewAs}
    />
  )
}
