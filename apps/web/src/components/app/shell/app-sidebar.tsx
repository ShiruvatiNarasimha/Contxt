"use client"

import {
  CheckIcon,
  ChevronsUpDownIcon,
  KeyboardIcon,
  LogOutIcon,
  MessageSquareIcon,
  MoonIcon,
  PlusIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  SunIcon,
  UserPlusIcon,
} from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState } from "react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { useLiveActions } from "@/lib/demo/actions-client"
import { syncProgress, useNow } from "@/lib/demo/hooks"
import { conflicts } from "@/lib/demo/knowledge"
import { signOut } from "@/lib/auth/actions"
import { connectorById } from "@/lib/demo/providers"
import { resetDemo } from "@/lib/demo/server-actions"
import { avatarFor } from "@/lib/people"
import { resetStore, setState, useStore } from "@/lib/demo/store"
import { cn } from "@/lib/utils"

import { Avatar, LunoMark } from "../common/person"
import { knowledgeNav, primaryNav, workspaceNav, type NavItem } from "./nav"
import { useAppSession } from "./session-context"
import { ShortcutsDialog } from "./shortcuts"

export function AppSidebar() {
  const { base } = useAppSession()
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  const conversations = useStore((s) => s.conversations)
  const actions = useLiveActions()
  const conflictState = useStore((s) => s.conflicts)

  const badges = {
    actions: actions.filter((a) => a.status === "proposed" && a.approver === "tom").length,
    conflicts: conflicts.filter(
      (c) => c.status === "open" && !conflictState[c.id]?.state?.match(/resolved|dismissed/),
    ).length,
  }

  const isActive = (href: string) => {
    const full = `${base}${href}`
    return href === "" ? pathname === base : pathname === full || pathname.startsWith(`${full}/`)
  }

  const renderItems = (items: NavItem[]) =>
    items.map((item) => (
      <SidebarMenuItem key={item.href}>
        <SidebarMenuButton
          asChild
          isActive={isActive(item.href)}
          tooltip={item.label}
          className="h-8 text-[13px]"
        >
          <Link href={`${base}${item.href}`} onClick={() => setOpenMobile(false)}>
            <item.icon strokeWidth={1.75} />
            <span>{item.label}</span>
          </Link>
        </SidebarMenuButton>
        {item.badge && badges[item.badge] > 0 ? (
          <SidebarMenuBadge
            className={cn(
              "font-mono text-[10px] tabular-nums",
              item.badge === "actions" ? "text-signal" : "text-ink-3",
            )}
          >
            {badges[item.badge]}
          </SidebarMenuBadge>
        ) : null}
      </SidebarMenuItem>
    ))

  return (
    <Sidebar collapsible="icon" className="border-r border-rule">
      <SidebarHeader className="gap-2 px-2 pt-3">
        <WorkspaceSwitcher />
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="Ask Luno"
              className="h-9 border border-rule-strong bg-paper-raised text-[13px] shadow-[0_1px_2px_rgb(21_20_18/0.05)] hover:border-ink-3 hover:bg-paper-raised"
            >
              <Link href={`${base}/ask`} onClick={() => setOpenMobile(false)}>
                <LunoMark size="xs" className="!size-[18px]" />
                <span className="flex-1">Ask Luno</span>
                <kbd className="font-mono text-[10px] text-ink-3 group-data-[collapsible=icon]:hidden">
                  ⌘J
                </kbd>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-0">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>{renderItems(primaryNav)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel className="font-mono text-[10px] tracking-[0.08em] text-ink-3 uppercase">
            Knowledge
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>{renderItems(knowledgeNav)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel className="font-mono text-[10px] tracking-[0.08em] text-ink-3 uppercase">
            Workspace
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>{renderItems(workspaceNav)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {conversations.length ? (
          <SidebarGroup className="group-data-[collapsible=icon]:hidden">
            <SidebarGroupLabel className="font-mono text-[10px] tracking-[0.08em] text-ink-3 uppercase">
              Recent
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {conversations.slice(0, 7).map((c) => (
                  <SidebarMenuItem key={c.id}>
                    <SidebarMenuButton
                      asChild
                      isActive={pathname === `${base}/ask/${c.id}`}
                      className="h-7 text-[13px] text-ink-2"
                    >
                      <Link href={`${base}/ask/${c.id}`} onClick={() => setOpenMobile(false)}>
                        <MessageSquareIcon strokeWidth={1.75} className="text-ink-3" />
                        <span className="truncate">{c.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : null}
      </SidebarContent>

      <SidebarFooter className="gap-1 border-t border-rule px-2 pb-3">
        <SyncStatus />
        <UserMenu />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

const PLAN_LABEL: Record<string, string> = {
  trial: "Trial",
  team: "Team",
  business: "Business",
  enterprise: "Enterprise",
}

function WorkspaceSwitcher() {
  const { workspace, workspaces, memberCount, base } = useAppSession()
  const router = useRouter()
  const people = memberCount === 1 ? "1 person" : `${memberCount} people`
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="h-11 gap-2.5 data-[state=open]:bg-sidebar-accent"
            >
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-ink font-serif text-[15px] text-paper">
                {workspace.name.charAt(0).toUpperCase()}
              </span>
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="truncate text-[13px] font-semibold">{workspace.name}</span>
                <span className="truncate font-mono text-[10px] text-ink-3">
                  {workspace.sampleData ? "Sample data" : (PLAN_LABEL[workspace.plan] ?? "Trial")} ·{" "}
                  {people}
                </span>
              </span>
              <ChevronsUpDownIcon className="ml-auto size-3.5 text-ink-3" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel className="font-mono text-[10px] tracking-[0.08em] text-ink-3 uppercase">
              Workspaces
            </DropdownMenuLabel>
            {workspaces.map((w) => (
              <DropdownMenuItem
                key={w.id}
                className="gap-2.5"
                onSelect={() => {
                  if (w.slug !== workspace.slug) router.push(`/${w.slug}/ask`)
                }}
              >
                <span className="inline-flex size-6 items-center justify-center rounded-md bg-ink font-serif text-[13px] text-paper">
                  {w.name.charAt(0).toUpperCase()}
                </span>
                <span className="grid min-w-0 flex-1 leading-tight">
                  <span className="truncate text-[13px] font-medium">{w.name}</span>
                  <span className="truncate font-mono text-[10px] text-ink-3">
                    luno.so/{w.slug} · {w.region.toUpperCase()}
                  </span>
                </span>
                {w.slug === workspace.slug ? <CheckIcon className="size-4" /> : null}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem
              className="gap-2.5 text-[13px]"
              onSelect={() => router.push("/onboarding?new=1")}
            >
              <PlusIcon className="size-4" />
              Create a workspace
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-[13px]"
              onSelect={() => router.push(`${base}/settings/members`)}
            >
              <UserPlusIcon className="size-4" />
              Invite people
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-[13px]"
              onSelect={() => router.push(`${base}/settings`)}
            >
              <SlidersHorizontalIcon className="size-4" />
              Workspace settings
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

function SyncStatus() {
  const { connections, base } = useAppSession()
  const now = useNow()
  const syncing = Object.entries(connections)
    .map(([id, c]) => ({ id: id as keyof typeof connectorById, p: syncProgress(c?.at ?? 0, now) }))
    .filter((x) => connectorById[x.id] && x.p < 1 && now > 0)
  const count = Object.keys(connections).length

  return (
    <Link
      href={`${base}/connections`}
      className="flex items-center gap-2 rounded-md px-2 py-1.5 font-mono text-[11px] text-ink-3 transition-colors group-data-[collapsible=icon]:hidden hover:bg-sidebar-accent hover:text-ink"
    >
      {syncing.length ? (
        <>
          <span className="live-dot size-1.5 shrink-0 rounded-full bg-signal text-signal" />
          <span className="truncate">
            Reading {connectorById[syncing[0].id].name} · {Math.round(syncing[0].p * 100)}%
          </span>
        </>
      ) : count ? (
        <>
          <span className="size-1.5 shrink-0 rounded-full bg-ok" />
          <span className="truncate">Up to date · {count} tools</span>
        </>
      ) : (
        <>
          <span className="size-1.5 shrink-0 rounded-full bg-rule-strong" />
          <span className="truncate">No tools connected</span>
        </>
      )}
    </Link>
  )
}

const ROLE_LABEL = { owner: "Owner", admin: "Admin", member: "Member" } as const

function UserMenu() {
  const { user, workspace, base } = useAppSession()
  const me = avatarFor(user)
  const theme = useStore((s) => s.theme)
  const router = useRouter()
  const [shortcuts, setShortcuts] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)

  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                size="lg"
                className="h-11 gap-2.5 data-[state=open]:bg-sidebar-accent"
              >
                <Avatar person={me} size="md" />
                <span className="grid min-w-0 flex-1 leading-tight">
                  <span className="truncate text-[13px] font-medium">{me.name}</span>
                  <span className="truncate text-[11px] text-ink-3">{user.email}</span>
                </span>
                <ChevronsUpDownIcon className="ml-auto size-3.5 text-ink-3" />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-60">
              <DropdownMenuLabel className="grid leading-tight">
                <span className="text-[13px]">{me.name}</span>
                <span className="text-[11px] font-normal text-ink-3">
                  {workspace.title ? `${workspace.title} · ` : ""}
                  {ROLE_LABEL[workspace.role]}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-[13px]"
                onSelect={() => router.push(`${base}/briefs#settings`)}
              >
                <SlidersHorizontalIcon className="size-4" />
                Brief & notification settings
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-[13px]"
                onSelect={() =>
                  setState((s) => ({ ...s, theme: s.theme === "dark" ? "light" : "dark" }))
                }
              >
                {theme === "dark" ? (
                  <SunIcon className="size-4" />
                ) : (
                  <MoonIcon className="size-4" />
                )}
                {theme === "dark" ? "Light mode" : "Dark mode"}
              </DropdownMenuItem>
              <DropdownMenuItem className="text-[13px]" onSelect={() => setShortcuts(true)}>
                <KeyboardIcon className="size-4" />
                Keyboard shortcuts
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {workspace.sampleData ? (
                <DropdownMenuItem className="text-[13px]" onSelect={() => setConfirmReset(true)}>
                  <RotateCcwIcon className="size-4" />
                  Reset the demo
                </DropdownMenuItem>
              ) : null}
              <form action={signOut}>
                <DropdownMenuItem asChild className="w-full text-[13px]">
                  <button type="submit">
                    <LogOutIcon className="size-4" />
                    Sign out
                  </button>
                </DropdownMenuItem>
              </form>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>

      <ShortcutsDialog open={shortcuts} onOpenChange={setShortcuts} />

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start the demo over?</AlertDialogTitle>
            <AlertDialogDescription>
              This signs you out and forgets the workspace, its connections, your conversations and
              every approval you made, so the next person sees it fresh.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                resetStore()
                void resetDemo()
              }}
            >
              Reset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
