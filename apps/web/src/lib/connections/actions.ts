"use server"

// Connecting tools. Every call goes to the API with the signed-in person’s session;
// the API checks they’re an admin and does the rest (jobs read the tool afterwards).
import { redirect } from "next/navigation"
import { z } from "zod"

import { apiClient, problemDetail } from "@/lib/api/client"
import type { Schemas } from "@/lib/api/types"
import { readSession } from "@/lib/server/session"

const Slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(48)
const Provider = z
  .string()
  .regex(/^[a-z0-9-]+$/)
  .max(40)

async function authedApi() {
  const session = await readSession()
  if (!session) redirect("/signin")
  return apiClient({ token: session.token })
}

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export async function previewStreams(input: {
  slug: string
  provider: string
}): Promise<Result<Schemas["StreamPreview"][]>> {
  const slug = Slug.parse(input.slug)
  const provider = Provider.parse(input.provider)
  const { data, error } = await (
    await authedApi()
  ).GET("/v1/workspaces/{slug}/connections/{provider}/streams", {
    params: { path: { slug, provider } },
  })
  if (!data)
    return { ok: false, error: problemDetail(error, "Couldn’t list what Luno would read.") }
  return { ok: true, data: data.streams }
}

export async function connectTool(input: {
  slug: string
  provider: string
  exclude?: string[]
}): Promise<Result<Schemas["ConnectStarted"]>> {
  const slug = Slug.parse(input.slug)
  const provider = Provider.parse(input.provider)
  const exclude = z
    .array(z.string().max(300))
    .max(200)
    .parse(input.exclude ?? [])
  const { data, error } = await (
    await authedApi()
  ).POST("/v1/workspaces/{slug}/connections/{provider}", {
    params: { path: { slug, provider } },
    body: { exclude },
  })
  if (!data) return { ok: false, error: problemDetail(error, "Couldn’t connect it. Try again.") }
  return { ok: true, data }
}

/** Connect several tools at once (“Connect all recommended”). */
export async function connectTools(input: {
  slug: string
  providers: string[]
}): Promise<{ connected: string[]; failed: { provider: string; error: string }[] }> {
  const providers = z.array(Provider).max(20).parse(input.providers)
  const connected: string[] = []
  const failed: { provider: string; error: string }[] = []
  for (const provider of providers) {
    const result = await connectTool({ slug: input.slug, provider })
    if (result.ok) connected.push(provider)
    else failed.push({ provider, error: result.error })
  }
  return { connected, failed }
}

export async function disconnectTool(input: {
  slug: string
  provider: string
}): Promise<Result<null>> {
  const slug = Slug.parse(input.slug)
  const provider = Provider.parse(input.provider)
  const { error, response } = await (
    await authedApi()
  ).DELETE("/v1/workspaces/{slug}/connections/{provider}", {
    params: { path: { slug, provider } },
  })
  if (!response.ok) return { ok: false, error: problemDetail(error, "Couldn’t disconnect it.") }
  return { ok: true, data: null }
}

export async function syncTool(input: {
  slug: string
  provider: string
}): Promise<Result<Schemas["ConnectionOut"]>> {
  const slug = Slug.parse(input.slug)
  const provider = Provider.parse(input.provider)
  const { data, error } = await (
    await authedApi()
  ).POST("/v1/workspaces/{slug}/connections/{provider}/sync", {
    params: { path: { slug, provider } },
  })
  if (!data) return { ok: false, error: problemDetail(error, "Couldn’t start a sync.") }
  return { ok: true, data }
}

export async function setPaused(input: {
  slug: string
  provider: string
  paused: boolean
}): Promise<Result<Schemas["ConnectionOut"]>> {
  const slug = Slug.parse(input.slug)
  const provider = Provider.parse(input.provider)
  const { data, error } = await (
    await authedApi()
  ).PATCH("/v1/workspaces/{slug}/connections/{provider}", {
    params: { path: { slug, provider } },
    body: { paused: input.paused === true },
  })
  if (!data) return { ok: false, error: problemDetail(error, "Couldn’t change it.") }
  return { ok: true, data }
}

export async function setStreamExcluded(input: {
  slug: string
  provider: string
  stream: string
  excluded: boolean
}): Promise<Result<Schemas["ConnectionOut"]>> {
  const slug = Slug.parse(input.slug)
  const provider = Provider.parse(input.provider)
  const stream = z.string().min(1).max(300).parse(input.stream)
  const { data, error } = await (
    await authedApi()
  ).PUT("/v1/workspaces/{slug}/connections/{provider}/exclusion", {
    params: { path: { slug, provider } },
    body: { stream, excluded: input.excluded === true },
  })
  if (!data) return { ok: false, error: problemDetail(error, "Couldn’t change it.") }
  return { ok: true, data }
}

/** For onboarding’s privacy step: exclusions by name, before or after connecting. */
export async function setExclusion(input: {
  slug: string
  provider: string
  kind: "channel" | "folder"
  externalId: string
  excluded: boolean
}): Promise<Result<null>> {
  const slug = Slug.parse(input.slug)
  const provider = Provider.parse(input.provider)
  const externalId = z.string().min(1).max(300).parse(input.externalId)
  const api = await authedApi()
  if (input.excluded) {
    const { error, response } = await api.POST("/v1/workspaces/{slug}/exclusions", {
      params: { path: { slug } },
      body: { provider, kind: input.kind, external_id: externalId, label: externalId },
    })
    if (!response.ok) return { ok: false, error: problemDetail(error, "Couldn’t save that.") }
    return { ok: true, data: null }
  }
  const { data } = await api.GET("/v1/workspaces/{slug}/exclusions", {
    params: { path: { slug } },
  })
  const match = data?.exclusions.find(
    (e) => e.provider === provider && e.kind === input.kind && e.external_id === externalId,
  )
  if (!match) return { ok: true, data: null }
  const { error, response } = await api.DELETE("/v1/workspaces/{slug}/exclusions/{exclusion_id}", {
    params: { path: { slug, exclusion_id: match.id } },
  })
  if (!response.ok) return { ok: false, error: problemDetail(error, "Couldn’t save that.") }
  return { ok: true, data: null }
}
