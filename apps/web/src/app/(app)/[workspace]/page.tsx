import type { Metadata } from "next"

import { HomeView } from "@/components/app/home/home-view"

export const metadata: Metadata = { title: "Home" }

export default async function HomePage({ searchParams }: PageProps<"/[workspace]">) {
  const { welcome } = await searchParams
  return <HomeView welcome={welcome === "1"} />
}
