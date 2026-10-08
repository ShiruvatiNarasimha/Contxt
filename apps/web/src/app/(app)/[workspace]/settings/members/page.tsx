import type { Metadata } from "next"

import { MembersSettings } from "@/components/app/settings/members-settings"
import { getInvitations, getMembers } from "@/lib/server/app"

export const metadata: Metadata = { title: "Members" }

export default async function MembersPage({ params }: PageProps<"/[workspace]/settings/members">) {
  const { workspace: slug } = await params
  const [members, invitations] = await Promise.all([getMembers(slug), getInvitations(slug)])
  return <MembersSettings members={members} invitations={invitations} />
}
