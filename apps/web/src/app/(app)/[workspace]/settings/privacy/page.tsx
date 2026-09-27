import type { Metadata } from "next"

import { PrivacySettings } from "@/components/app/settings/privacy-settings"

export const metadata: Metadata = { title: "Privacy & data" }

export default function PrivacyPage() {
  return <PrivacySettings />
}
