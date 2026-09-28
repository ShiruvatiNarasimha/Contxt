"use server"

// Answer feedback, share checks and deleting conversations — through the API with the
// signed-in person’s session.
import { redirect } from "next/navigation"
import { z } from "zod"

import { apiClient, problemDetail } from "@/lib/api/client"
import { readSession } from "@/lib/server/session"

const Slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(48)
const Audience = z.string().regex(/^(dm|channel:[0-9a-f-]{36})$/)

async function authedApi() {
  const session = await readSession()
  if (!session) redirect("/signin")
  return apiClient({ token: session.token })
}

export async function rateAnswer(input: {
  slug: string
  answerId: string
  rating: "up" | "down"
  note?: string
}): Promise<{ ok: true } | { error: string }> {
  const slug = Slug.parse(input.slug)
  const answerId = z.uuid().parse(input.answerId)
  const rating = z.enum(["up", "down"]).parse(input.rating)
  const note = z.string().trim().max(1000).optional().parse(input.note)
  const { error, response } = await (
    await authedApi()
  ).PUT("/v1/workspaces/{slug}/answers/{answer_id}/feedback", {
    params: { path: { slug, answer_id: answerId } },
    body: { rating, note: note || null },
  })
  if (!response.ok) return { error: problemDetail(error, "Couldn’t save that.") }
  return { ok: true }
}

export async function checkShare(input: {
  slug: string
  answerId: string
  audience: string
}): Promise<{ ok: boolean; blocked: number; readers: number } | { error: string }> {
  const slug = Slug.parse(input.slug)
  const answerId = z.uuid().parse(input.answerId)
  const audience = Audience.parse(input.audience)
  const { data, error } = await (
    await authedApi()
  ).POST("/v1/workspaces/{slug}/answers/{answer_id}/share-check", {
    params: { path: { slug, answer_id: answerId } },
    body: { audience },
  })
  if (!data) return { error: problemDetail(error, "Couldn’t check that.") }
  return data
}

export async function deleteConversation(input: {
  slug: string
  conversationId: string
}): Promise<{ ok: true } | { error: string }> {
  const slug = Slug.parse(input.slug)
  const conversationId = z.uuid().parse(input.conversationId)
  const { error, response } = await (
    await authedApi()
  ).DELETE("/v1/workspaces/{slug}/conversations/{conversation_id}", {
    params: { path: { slug, conversation_id: conversationId } },
  })
  if (!response.ok) return { error: problemDetail(error, "Couldn’t delete it.") }
  return { ok: true }
}
