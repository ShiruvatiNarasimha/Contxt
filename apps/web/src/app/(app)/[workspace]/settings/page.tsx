import type { Metadata } from "next"

import { GeneralSettings } from "@/components/app/settings/general-settings"

export const metadata: Metadata = { title: "General" }

export default function GeneralPage() {
  return <GeneralSettings />
}
