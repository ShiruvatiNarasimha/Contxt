import type { Metadata } from "next"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { AppSidebar } from "@/components/app/shell/app-sidebar"
import { AppHeader } from "@/components/app/shell/app-header"
import { CommandMenu } from "@/components/app/shell/command-menu"
import {
  SessionProvider,
  type AppConnection,
  type AppWorkspace,
} from "@/components/app/shell/session-context"
import { SyncPoller } from "@/components/app/shell/sync-poller"
import { AppToaster, ThemeSync } from "@/components/app/shell/theme-sync"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { isConnectorId, type ConnectorId } from "@/lib/demo/providers"
import { peopleFor } from "@/lib/demo/session"
import {
  getConnections,
  getConversations,
  getMe,
  getMembers,
  getWorkspace,
  type ApiWorkspace,
} from "@/lib/server/app"
import { landingPath } from "@/lib/server/seal"

export const metadata: Metadata = {
  title: { default: "Luno", template: "%s · Luno" },
  robots: { index: false },
}

function toWorkspace(w: ApiWorkspace): AppWorkspace {
  return {
    id: w.id,
    slug: w.slug,
    name: w.name,
    region: w.region,
    size: w.size ?? null,
    plan: w.plan,
    sampleData: w.sample_data,
    role: w.role,
    title: w.title ?? null,
    timezone: w.timezone ?? null,
    asOf: w.as_of ?? null,
  }
}

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/[workspace]">) {
  const { workspace: slug } = await params
  const [me, workspace] = await Promise.all([getMe(landingPath(slug)), getWorkspace(slug)])
  // Not a member (or no such workspace): continue to one they do belong to.
  if (!workspace) redirect("/auth/continue")

  const [members, tools, conversations, store] = await Promise.all([
    getMembers(slug),
    getConnections(slug),
    getConversations(slug),
    cookies(),
  ])
  const sidebarOpen = store.get("sidebar_state")?.value !== "false"
  const connections: Partial<Record<ConnectorId, AppConnection>> = {}
  for (const c of tools.connections) if (isConnectorId(c.provider)) connections[c.provider] = c

  return (
    <SessionProvider
      value={{
        user: {
          id: me.user.id,
          name: me.user.name,
          email: me.user.email,
          avatarUrl: me.user.avatar_url ?? null,
        },
        workspace: toWorkspace(workspace),
        workspaces: me.workspaces.map(toWorkspace),
        memberCount: members.filter((m) => m.status === "active").length,
        people: peopleFor({ name: me.user.name, email: me.user.email }),
        connections,
        connected: Object.keys(connections) as ConnectorId[],
        available: tools.available.filter(isConnectorId),
        conversations: conversations.slice(0, 20).map((c) => ({ id: c.id, title: c.title })),
        base: `/${workspace.slug}`,
      }}
    >
      <ThemeSync />
      <SyncPoller active={tools.connections.some((c) => c.syncing)} />
      <SidebarProvider defaultOpen={sidebarOpen}>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <AppHeader />
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </SidebarInset>
      </SidebarProvider>
      <CommandMenu />
      <AppToaster />
    </SessionProvider>
  )
}
