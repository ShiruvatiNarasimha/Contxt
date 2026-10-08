"use client"

import { SearchIcon, UserPlusIcon, XIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { Schemas } from "@/lib/api/types"
import { avatarFor } from "@/lib/people"
import { cn } from "@/lib/utils"
import { changeRole, inviteMembers, revokeInvitation } from "@/lib/workspaces/actions"

import { Pill } from "../common/page"
import { Avatar } from "../common/person"
import { RelativeTime } from "../common/relative-time"
import { useAppSession, useIsAdmin, type WorkspaceRole } from "../shell/session-context"
import { fieldClass, SettingsHeader } from "./section"

const ROLE_LABEL: Record<WorkspaceRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
}

type Member = Schemas["MemberOut"]
type Invitation = Schemas["InvitationOut"]

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

export function MembersSettings({
  members,
  invitations,
}: {
  members: Member[]
  invitations: Invitation[]
}) {
  const { user, workspace } = useAppSession()
  const canManage = useIsAdmin()
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [emails, setEmails] = useState("")
  const [role, setRole] = useState<"member" | "admin">("member")
  const [pending, startTransition] = useTransition()

  const active = members.filter((m) => m.status === "active")
  const list = active.filter(
    (m) =>
      !query || `${m.name} ${m.email} ${m.title ?? ""}`.toLowerCase().includes(query.toLowerCase()),
  )

  const invite = (e: React.FormEvent) => {
    e.preventDefault()
    const found = emails
      .split(/[\s,;]+/)
      .map((x) => x.trim())
      .filter((x) => EMAIL.test(x))
    if (!found.length) {
      toast.error("Add at least one email address.")
      return
    }
    startTransition(async () => {
      const result = await inviteMembers({ slug: workspace.slug, emails: found, role })
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      const skipped = [
        result.alreadyMembers.length
          ? `${plural(result.alreadyMembers.length, "person is", "people are")} already here`
          : "",
        result.alreadyInvited.length
          ? `${plural(result.alreadyInvited.length, "was", "were")} already invited`
          : "",
      ].filter(Boolean)
      if (result.invited.length) {
        toast.success(`Invited ${plural(result.invited.length, "person", "people")}`, {
          description:
            skipped.join(" · ") ||
            "They join the moment they sign in with that address. We sent each an email.",
        })
      } else {
        toast.message("No new invitations", { description: skipped.join(" · ") })
      }
      setEmails("")
      setOpen(false)
      router.refresh()
    })
  }

  const setMemberRole = (m: Member, next: "admin" | "member") => {
    startTransition(async () => {
      const result = await changeRole({ slug: workspace.slug, userId: m.user_id, role: next })
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      toast.success(`${m.name.split(" ")[0]} is now ${next === "admin" ? "an admin" : "a member"}`)
      router.refresh()
    })
  }

  const revoke = (invitation: Invitation) => {
    startTransition(async () => {
      const result = await revokeInvitation({ slug: workspace.slug, id: invitation.id })
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      toast.success("Invitation revoked", { description: invitation.email })
      router.refresh()
    })
  }

  return (
    <div>
      <SettingsHeader
        title="Members"
        description={`${plural(active.length, "person", "people")}${invitations.length ? ` and ${invitations.length} invited` : ""}. Roles control workspace settings only; what each person can see always comes from the tools themselves.`}
        actions={
          canManage ? (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-[13px] font-medium text-paper hover:opacity-90"
            >
              <UserPlusIcon className="size-3.5" strokeWidth={2} />
              Invite people
            </button>
          ) : null
        }
      />
      <div className="mt-5 flex h-9 items-center gap-2 rounded-md border border-rule-strong bg-paper-raised px-3 focus-within:border-ink-3">
        <SearchIcon className="size-3.5 text-ink-3" strokeWidth={2} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search people"
          aria-label="Search people"
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
        />
      </div>

      <div className="mt-4 overflow-x-auto rounded-lg border border-rule bg-paper-raised">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="border-b border-rule text-left text-xs text-ink-3">
              <th className="px-4 py-2.5 font-medium">Name</th>
              <th className="px-4 py-2.5 font-medium">Title</th>
              <th className="px-4 py-2.5 font-medium">Last active</th>
              <th className="px-4 py-2.5 font-medium">Role</th>
            </tr>
          </thead>
          <tbody>
            {invitations.map((i) => (
              <tr key={i.id} className="border-b border-rule">
                <td className="px-4 py-2.5">
                  <p className="text-ink-2">{i.email}</p>
                </td>
                <td className="px-4 py-2.5 text-ink-3">—</td>
                <td className="px-4 py-2.5">
                  <Pill tone="neutral">Invited</Pill>
                </td>
                <td className="px-4 py-2.5 text-ink-2">
                  <span className="inline-flex items-center gap-2">
                    {ROLE_LABEL[i.role]}
                    {canManage ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => revoke(i)}
                        aria-label={`Revoke the invitation for ${i.email}`}
                        className="inline-flex size-6 items-center justify-center rounded text-ink-3 hover:bg-paper-sunken hover:text-ink"
                      >
                        <XIcon className="size-3.5" strokeWidth={2} />
                      </button>
                    ) : null}
                  </span>
                </td>
              </tr>
            ))}
            {list.map((m) => {
              const me = m.user_id === user.id
              return (
                <tr key={m.user_id} className="border-b border-rule last:border-b-0">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar person={avatarFor({ id: m.user_id, name: m.name })} size="md" />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {m.name}{" "}
                          {me ? <span className="font-normal text-ink-3">(you)</span> : null}
                        </p>
                        <p className="truncate text-xs text-ink-3">{m.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-ink-2">{m.title ?? "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-ink-3">
                    {me ? (
                      "Now"
                    ) : m.last_active_at ? (
                      <RelativeTime iso={m.last_active_at} />
                    ) : (
                      "Not yet"
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {m.role === "owner" || !canManage ? (
                      <span className="text-ink-2">{ROLE_LABEL[m.role]}</span>
                    ) : (
                      <select
                        value={m.role}
                        disabled={pending}
                        aria-label={`Role for ${m.name}`}
                        onChange={(e) => setMemberRole(m, e.target.value as "admin" | "member")}
                        className={cn(fieldClass, "h-8 w-28")}
                      >
                        <option value="admin">Admin</option>
                        <option value="member">Member</option>
                      </select>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 font-mono text-[11px] text-ink-3">
        {query
          ? `Showing ${list.length} of ${active.length}.`
          : "People join when they sign in with an invited address."}
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-rule bg-paper-raised sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl font-normal">Invite people</DialogTitle>
            <DialogDescription>
              Each person gets an email and joins when they sign in with that address. They connect
              their own email and calendar.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={invite} className="grid gap-3">
            <label className="grid gap-1.5 text-[13px] font-medium">
              Email addresses
              <textarea
                value={emails}
                onChange={(e) => setEmails(e.target.value)}
                rows={3}
                placeholder="name@company.com, another@company.com"
                className="rounded-md border border-rule-strong bg-paper-raised px-3 py-2 text-[13px] font-normal outline-none focus-visible:border-ink"
              />
            </label>
            <label className="grid gap-1.5 text-[13px] font-medium">
              Role
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "member" | "admin")}
                className={fieldClass}
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <button
              type="submit"
              disabled={pending}
              className="mt-2 h-9 rounded-md bg-ink text-[13px] font-medium text-paper hover:opacity-90 disabled:opacity-60"
            >
              {pending ? "Sending…" : "Send invites"}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
