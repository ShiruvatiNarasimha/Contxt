import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { ConnectionDetail } from "@/components/app/connections/connection-detail"
import { connectorById, isConnectorId } from "@/lib/demo/providers"
import { getConnection } from "@/lib/server/app"

export async function generateMetadata({
  params,
}: PageProps<"/[workspace]/connections/[id]">): Promise<Metadata> {
  const { id } = await params
  return { title: isConnectorId(id) ? connectorById[id].name : "Connection" }
}

export default async function ConnectionPage({
  params,
}: PageProps<"/[workspace]/connections/[id]">) {
  const { workspace, id } = await params
  if (!isConnectorId(id)) notFound()
  const connection = await getConnection(workspace, id)
  return <ConnectionDetail connector={connectorById[id]} connection={connection} />
}
