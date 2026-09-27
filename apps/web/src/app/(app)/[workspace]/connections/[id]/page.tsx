import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { ConnectionDetail } from "@/components/app/connections/connection-detail"
import { connectorById, type ConnectorId } from "@/lib/demo/providers"

export async function generateMetadata({
  params,
}: PageProps<"/[workspace]/connections/[id]">): Promise<Metadata> {
  const { id } = await params
  return { title: connectorById[id as ConnectorId]?.name ?? "Connection" }
}

export default async function ConnectionPage({
  params,
}: PageProps<"/[workspace]/connections/[id]">) {
  const { id } = await params
  const connector = connectorById[id as ConnectorId]
  if (!connector) notFound()
  return <ConnectionDetail connector={connector} />
}
