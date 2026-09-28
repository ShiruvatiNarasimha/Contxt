import type { Metadata } from "next"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { AppSidebar } from "@/components/app/shell/app-sidebar"
import { AppHeader } from "@/components/app/shell/app-header"
import { CommandMenu } from "@/components/app/shell/command-menu"
import { SessionProvider } from "@/components/app/shell/session-context"
import { AppToaster, ThemeSync } from "@/components/app/shell/theme-sync"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { connectedIds, peopleFor, readSession } from "@/lib/demo/session"
import { landingPath } from "@/lib/demo/session-shared"

export const metadata: Metadata = {
  title: { default: "Luno", template: "%s · Luno" },
  robots: { index: false },
}

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/[workspace]">) {
  const { workspace: slug } = await params
  const { session, workspace, connections } = await readSession()
  if (!session) redirect(`/signin?next=${landingPath(slug)}`)
  if (!workspace) redirect("/onboarding")
  if (workspace.slug !== slug) redirect(landingPath(workspace.slug))

  const sidebarOpen = (await cookies()).get("sidebar_state")?.value !== "false"

  return (
    <SessionProvider
      value={{
        user: session,
        workspace,
        people: peopleFor(session),
        connections,
        connected: connectedIds(connections),
        base: `/${workspace.slug}`,
      }}
    >
      <ThemeSync />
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
