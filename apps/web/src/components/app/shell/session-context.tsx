"use client"

import { createContext, useContext, type ReactNode } from "react"

import type { Schemas } from "@/lib/api/types"
import type { Member, PersonId } from "@/lib/demo/people"
import type { ConnectorId } from "@/lib/demo/providers"

export type AppUser = { id: string; name: string; email: string; avatarUrl: string | null }

export type WorkspaceRole = "owner" | "admin" | "member"

export type AppWorkspace = {
  id: string
  slug: string
  name: string
  region: "us" | "eu"
  size: string | null
  plan: string
  sampleData: boolean
  /** The signed-in person’s role here. */
  role: WorkspaceRole
  title: string | null
  /** IANA timezone for the workspace’s clock (sample workspaces: the story’s). */
  timezone: string | null
  /** Sample workspaces are a snapshot; this is their “now”. */
  asOf: string | null
}

/** A connected tool as the API reports it: status, sync progress, streams. */
export type AppConnection = Schemas["ConnectionOut"]

export type AppSession = {
  user: AppUser
  workspace: AppWorkspace
  /** Every workspace the person belongs to, for the switcher. */
  workspaces: AppWorkspace[]
  memberCount: number
  /** The sample directory (Halcyon) for screens still on prototype data. */
  people: Record<PersonId, Member>
  /** Connected tools by id, with live sync state from the API. */
  connections: Partial<Record<ConnectorId, AppConnection>>
  connected: ConnectorId[]
  /** Tools this workspace can connect now (sample content, or set up on this deployment). */
  available: ConnectorId[]
  /** The person’s recent conversations here, newest first. */
  conversations: { id: string; title: string }[]
  base: string
}

const Context = createContext<AppSession | null>(null)

export function SessionProvider({ value, children }: { value: AppSession; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useAppSession() {
  const value = useContext(Context)
  if (!value) throw new Error("useAppSession must be used inside the app layout.")
  return value
}

export function usePeople() {
  return useAppSession().people
}

export function useIsAdmin() {
  const { workspace } = useAppSession()
  return workspace.role === "owner" || workspace.role === "admin"
}
