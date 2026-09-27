"use client"

import { createContext, useContext, type ReactNode } from "react"

import type { Member, PersonId } from "@/lib/demo/people"
import type { ConnectorId } from "@/lib/demo/providers"
import type { Connections, Session, Workspace } from "@/lib/demo/session-shared"

export type AppSession = {
  user: Session
  workspace: Workspace
  people: Record<PersonId, Member>
  connections: Connections
  connected: ConnectorId[]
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
