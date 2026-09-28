"use server"

import { redirect } from "next/navigation"
import { z } from "zod"

import { apiClient, problemDetail } from "@/lib/api/client"
import { landingPath } from "@/lib/server/seal"
import { readSession } from "@/lib/server/session"

async function authedApi() {
  const session = await readSession()
  // Signed out in another tab: go and sign in again rather than fail quietly.
  if (!session) redirect("/signin")
  return apiClient({ token: session.token })
}

const Exclusion = z.object({
  provider: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .max(40),
  kind: z.enum(["channel", "folder", "label", "person", "domain"]),
  external_id: z.string().trim().min(1).max(300),
  label: z.string().trim().max(200).optional(),
})

const CreateWorkspace = z.object({
  name: z.string().trim().min(2).max(60),
  region: z.enum(["us", "eu"]),
  size: z.string().max(20),
  title: z.string().trim().max(60),
  uses: z.array(z.string().max(60)).max(8),
  sampleData: z.boolean(),
  profileName: z.string().trim().min(1).max(80).optional(),
  /** Never read these, from the first sync on. Left out: the API’s defaults. */
  exclusions: z.array(Exclusion).max(50).optional(),
})

export async function createWorkspace(
  input: z.input<typeof CreateWorkspace>,
): Promise<{ next: string; slug: string } | { error: string }> {
  const parsed = CreateWorkspace.safeParse(input)
  if (!parsed.success) return { error: "Give your workspace a name." }
  const { profileName, sampleData, exclusions, ...workspace } = parsed.data
  const api = await authedApi()
  if (profileName) {
    await api.PATCH("/v1/me", { body: { name: profileName } })
  }
  const { data, error, response } = await api.POST("/v1/workspaces", {
    body: {
      ...workspace,
      title: workspace.title || null,
      sample_data: sampleData,
      exclusions: exclusions ?? null,
    },
  })
  if (response.status === 401) redirect("/auth/signout?next=/onboarding")
  if (!data) return { error: problemDetail(error, "Couldn’t create the workspace. Try again.") }
  return { next: landingPath(data.slug), slug: data.slug }
}

const Slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(48)

const Invite = z.object({
  slug: Slug,
  emails: z.array(z.email().max(254)).min(1).max(50),
  role: z.enum(["member", "admin"]),
})

export type InviteResult =
  | { invited: string[]; alreadyMembers: string[]; alreadyInvited: string[]; emailsSent: number }
  | { error: string }

export async function inviteMembers(input: z.input<typeof Invite>): Promise<InviteResult> {
  const parsed = Invite.safeParse(input)
  if (!parsed.success) return { error: "Add at least one valid email address." }
  const api = await authedApi()
  const { data, error } = await api.POST("/v1/workspaces/{slug}/invitations", {
    params: { path: { slug: parsed.data.slug } },
    body: { emails: parsed.data.emails, role: parsed.data.role },
  })
  if (!data) return { error: problemDetail(error, "Couldn’t send the invitations.") }
  return {
    invited: data.invited.map((i) => i.email),
    alreadyMembers: data.already_members,
    alreadyInvited: data.already_invited,
    emailsSent: data.emails_sent,
  }
}

export async function revokeInvitation(input: { slug: string; id: string }) {
  const slug = Slug.parse(input.slug)
  const id = z.uuid().parse(input.id)
  const api = await authedApi()
  const { error, response } = await api.DELETE(
    "/v1/workspaces/{slug}/invitations/{invitation_id}",
    {
      params: { path: { slug, invitation_id: id } },
    },
  )
  if (!response.ok) return { error: problemDetail(error, "Couldn’t revoke the invitation.") }
  return { ok: true as const }
}

export async function changeRole(input: {
  slug: string
  userId: string
  role: "admin" | "member"
}) {
  const slug = Slug.parse(input.slug)
  const userId = z.uuid().parse(input.userId)
  const role = z.enum(["admin", "member"]).parse(input.role)
  const api = await authedApi()
  const { data, error } = await api.PATCH("/v1/workspaces/{slug}/members/{user_id}", {
    params: { path: { slug, user_id: userId } },
    body: { role },
  })
  if (!data) return { error: problemDetail(error, "Couldn’t change the role.") }
  return { ok: true as const, role: data.role }
}

/** Setup is done: remember it, and go to the workspace (optionally asking a question). */
export async function finishOnboarding(input: {
  slug: string
  question?: string
}): Promise<{ next: string } | { error: string }> {
  const slug = Slug.parse(input.slug)
  const question = z.string().trim().max(500).optional().parse(input.question)
  const api = await authedApi()
  const { error, response } = await api.PATCH("/v1/workspaces/{slug}", {
    params: { path: { slug } },
    body: { onboarded: true },
  })
  if (response.status === 401) redirect("/auth/signout?next=/onboarding")
  if (!response.ok) return { error: problemDetail(error, "Couldn’t finish setup. Try again.") }
  const next = landingPath(slug)
  return { next: question ? `${next}?q=${encodeURIComponent(question)}` : next }
}
