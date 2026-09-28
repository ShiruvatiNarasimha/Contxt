import "server-only"

import { redirect } from "next/navigation"
import { cache } from "react"

import { apiClient, type Schemas } from "@/lib/api/client"

import { readSession } from "./session"

export type Me = Schemas["MeOut"]
export type ApiWorkspace = Schemas["WorkspaceOut"]
export type ApiMember = Schemas["MemberOut"]

// Request-scoped loaders for Server Components. `cache` dedupes them within one
// render, so a layout and its page share one API call.

/** An API client authenticated as the signed-in person, or a redirect to sign in. */
export const requireApi = cache(async (next: string) => {
  const session = await readSession()
  if (!session) redirect(`/signin?next=${encodeURIComponent(next)}`)
  return { session, api: apiClient({ token: session.token }) }
})

/** Where to go when the API says the session has ended (signed out elsewhere, expired). */
export function sessionEnded(next: string): never {
  redirect(`/auth/signout?next=${encodeURIComponent(next)}`)
}

export const getMe = cache(async (next: string): Promise<Me> => {
  const { api } = await requireApi(next)
  const { data, response } = await api.GET("/v1/me")
  if (response.status === 401) sessionEnded(next)
  if (!data) throw new Error(`GET /v1/me failed with ${response.status}`)
  return data
})

/** The workspace at `slug` with the caller’s role, or null if they aren’t a member. */
export const getWorkspace = cache(async (slug: string): Promise<ApiWorkspace | null> => {
  const next = `/${slug}`
  const { api } = await requireApi(next)
  const { data, response } = await api.GET("/v1/workspaces/{slug}", {
    params: { path: { slug } },
  })
  if (response.status === 401) sessionEnded(next)
  if (response.status === 404 || response.status === 422) return null
  if (!data) throw new Error(`GET /v1/workspaces/{slug} failed with ${response.status}`)
  return data
})

export const getMembers = cache(async (slug: string): Promise<ApiMember[]> => {
  const next = `/${slug}/settings/members`
  const { api } = await requireApi(next)
  const { data, response } = await api.GET("/v1/workspaces/{slug}/members", {
    params: { path: { slug } },
  })
  if (response.status === 401) sessionEnded(next)
  if (!data) throw new Error(`GET /v1/workspaces/{slug}/members failed with ${response.status}`)
  return data.members
})

export type ApiInvitation = Schemas["InvitationOut"]

/** Pending invitations; empty for people who can’t manage members. */
export const getInvitations = cache(async (slug: string): Promise<ApiInvitation[]> => {
  const next = `/${slug}/settings/members`
  const { api } = await requireApi(next)
  const { data, response } = await api.GET("/v1/workspaces/{slug}/invitations", {
    params: { path: { slug } },
  })
  if (response.status === 401) sessionEnded(next)
  if (response.status === 403) return []
  if (!data) throw new Error(`GET /v1/workspaces/{slug}/invitations failed with ${response.status}`)
  return data.invitations
})

export type ApiConnections = Schemas["ConnectionList"]

export const getConnections = cache(async (slug: string): Promise<ApiConnections> => {
  const next = `/${slug}/connections`
  const { api } = await requireApi(next)
  const { data, response } = await api.GET("/v1/workspaces/{slug}/connections", {
    params: { path: { slug } },
  })
  if (response.status === 401) sessionEnded(next)
  if (!data) throw new Error(`GET /v1/workspaces/{slug}/connections failed with ${response.status}`)
  return data
})

export type ApiConnection = Schemas["ConnectionOut"]

/** One connection with its streams and activity, or null when it isn’t connected. */
export const getConnection = cache(
  async (slug: string, provider: string): Promise<ApiConnection | null> => {
    const next = `/${slug}/connections/${provider}`
    const { api } = await requireApi(next)
    const { data, response } = await api.GET("/v1/workspaces/{slug}/connections/{provider}", {
      params: { path: { slug, provider } },
    })
    if (response.status === 401) sessionEnded(next)
    if (response.status === 404) return null
    if (!data) throw new Error(`GET connection failed with ${response.status}`)
    return data
  },
)

export type ApiExclusion = Schemas["ExclusionOut"]

/** What the workspace never reads (channels, folders…), oldest first. */
export const getExclusions = cache(async (slug: string): Promise<ApiExclusion[]> => {
  const next = `/${slug}/settings/privacy`
  const { api } = await requireApi(next)
  const { data, response } = await api.GET("/v1/workspaces/{slug}/exclusions", {
    params: { path: { slug } },
  })
  if (response.status === 401) sessionEnded(next)
  if (!data) throw new Error(`GET /v1/workspaces/{slug}/exclusions failed with ${response.status}`)
  return data.exclusions
})

export type ApiConversationSummary = Schemas["ConversationSummaryOut"]

/** The signed-in person’s conversations here, most recent first. */
export const getConversations = cache(async (slug: string): Promise<ApiConversationSummary[]> => {
  const next = `/${slug}/ask`
  const { api } = await requireApi(next)
  const { data, response } = await api.GET("/v1/workspaces/{slug}/conversations", {
    params: { path: { slug } },
  })
  if (response.status === 401) sessionEnded(next)
  if (!data) throw new Error(`GET conversations failed with ${response.status}`)
  return data.conversations
})

export type ApiConversation = Schemas["ConversationOut"]

/** One of the signed-in person’s conversations, or null if it isn’t theirs (or gone). */
export const getConversation = cache(
  async (slug: string, id: string): Promise<ApiConversation | null> => {
    const next = `/${slug}/ask/${id}`
    const { api } = await requireApi(next)
    const { data, response } = await api.GET(
      "/v1/workspaces/{slug}/conversations/{conversation_id}",
      { params: { path: { slug, conversation_id: id } } },
    )
    if (response.status === 401) sessionEnded(next)
    if (response.status === 404 || response.status === 422) return null
    if (!data) throw new Error(`GET conversation failed with ${response.status}`)
    return data
  },
)

export type ApiAudiences = Schemas["AudienceList"]

/** Who answers can be for (channels the person is in), and people admins can preview as. */
export const getAudiences = cache(async (slug: string): Promise<ApiAudiences> => {
  const next = `/${slug}/ask`
  const { api } = await requireApi(next)
  const { data, response } = await api.GET("/v1/workspaces/{slug}/audiences", {
    params: { path: { slug } },
  })
  if (response.status === 401) sessionEnded(next)
  if (!data) throw new Error(`GET audiences failed with ${response.status}`)
  return data
})
