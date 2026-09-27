import type { Metadata } from "next"

import { PoliciesSettings } from "@/components/app/settings/policies-settings"

export const metadata: Metadata = { title: "Action policies" }

export default function PoliciesPage() {
  return <PoliciesSettings />
}
