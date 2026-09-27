import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { EntityView } from "@/components/app/knowledge/entity-view"
import { docMetaFor } from "@/lib/demo/doc-meta"
import { entityById } from "@/lib/demo/knowledge"
import { connectedIds, peopleFor, readSession } from "@/lib/demo/session"
import { makeVisible, visibleEntity } from "@/lib/demo/visible"

export async function generateMetadata({
  params,
}: PageProps<"/[workspace]/knowledge/[entity]">): Promise<Metadata> {
  const { entity } = await params
  return { title: entityById[entity]?.name ?? "Not found" }
}

export default async function EntityPage({ params }: PageProps<"/[workspace]/knowledge/[entity]">) {
  const { entity: id } = await params
  const entity = entityById[id]
  if (!entity) notFound()
  const { session, connections } = await readSession()
  const visible = makeVisible(connectedIds(connections))
  const docs = docMetaFor("tom", peopleFor(session).tom.name)
  const visibleDocs = Object.fromEntries(Object.entries(docs).filter(([docId]) => visible(docId)))
  return <EntityView entity={visibleEntity(entity, visible)} docs={visibleDocs} />
}
