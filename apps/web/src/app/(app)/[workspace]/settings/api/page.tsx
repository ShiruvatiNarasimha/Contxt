import type { Metadata } from "next"

import { ApiSettings } from "@/components/app/settings/api-settings"

export const metadata: Metadata = { title: "API & MCP" }

export default function ApiPage() {
  return <ApiSettings />
}
