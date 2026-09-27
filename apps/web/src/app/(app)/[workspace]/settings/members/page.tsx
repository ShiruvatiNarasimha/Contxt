import type { Metadata } from "next"

import { MembersSettings } from "@/components/app/settings/members-settings"

export const metadata: Metadata = { title: "Members" }

export default function MembersPage() {
  return <MembersSettings />
}
