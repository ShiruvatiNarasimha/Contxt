"use client"

import { SearchIcon, UserPlusIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { internalIds, MEMBER_COUNT, type WorkspaceRole } from "@/lib/demo/people"
import { addAudit, demoNow, setState, useStore } from "@/lib/demo/store"
import { ago } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { Pill } from "../common/page"
import { Avatar } from "../common/person"
import { useAppSession } from "../shell/session-context"
import { fieldClass, SettingsHeader } from "./section"

const ROLE_LABEL: Record<WorkspaceRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
}

export function MembersSettings() {
  const { people } = useAppSession()
  const invites = useStore((s) => s.invites)
  const [query, setQuery] = useState("")
  const [roles, setRoles] = useState<Record<string, WorkspaceRole>>({})
  const [open, setOpen] = useState(false)
  const [emails, setEmails] = useState("")
  const [role, setRole] = useState<WorkspaceRole>("member")

  const list = internalIds
    .map((id) => people[id])
    .filter(
      (p) =>
        !query ||
        `${p.name} ${p.email} ${p.role} ${p.team}`.toLowerCase().includes(query.toLowerCase()),
    )

  const invite = (e: React.FormEvent) => {
    e.preventDefault()
    const found = emails
      .split(/[\s,;]+/)
      .map((x) => x.trim())
      .filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x))
    if (!found.length) {
      toast.error("Add at least one email address.")
      return
    }
    setState((s) => ({
      ...s,
      invites: [...found.map((email) => ({ email, role, at: demoNow() })), ...s.invites],
    }))
    for (const email of found)
      addAudit({
        actor: "tom",
        verb: "invited",
        object: `${email} as ${ROLE_LABEL[role].toLowerCase()}`,
        category: "admin",
      })
    toast.success(`Invited ${found.length} ${found.length === 1 ? "person" : "people"}`, {
      description: "They’ll get an email to sign in with SSO.",
    })
    setEmails("")
    setOpen(false)
  }

  return (
    <div>
      <SettingsHeader
        title="Members"
        description={`${MEMBER_COUNT} people${invites.length ? ` and ${invites.length} invited` : ""}. Roles control workspace settings only; what each person can see always comes from the tools themselves.`}
        actions={
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-[13px] font-medium text-paper hover:opacity-90"
          >
            <UserPlusIcon className="size-3.5" strokeWidth={2} />
            Invite people
          </button>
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
              <th className="px-4 py-2.5 font-medium">Team</th>
              <th className="px-4 py-2.5 font-medium">Last active</th>
              <th className="px-4 py-2.5 font-medium">Role</th>
            </tr>
          </thead>
          <tbody>
            {invites.map((i) => (
              <tr key={i.email} className="border-b border-rule">
                <td className="px-4 py-2.5">
                  <p className="text-ink-2">{i.email}</p>
                </td>
                <td className="px-4 py-2.5 text-ink-3">—</td>
                <td className="px-4 py-2.5">
                  <Pill tone="neutral">Invited</Pill>
                </td>
                <td className="px-4 py-2.5 text-ink-2">{ROLE_LABEL[i.role]}</td>
              </tr>
            ))}
            {list.map((p) => {
              const current = roles[p.id] ?? p.access
              return (
                <tr key={p.id} className="border-b border-rule last:border-b-0">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar person={p} size="md" />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {p.name}{" "}
                          {p.id === "tom" ? (
                            <span className="font-normal text-ink-3">(you)</span>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-ink-3">{p.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-ink-2">
                    {p.team}
                    <span className="block text-xs text-ink-3">{p.role}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-ink-3">
                    {p.id === "tom" ? "Now" : ago(p.lastActive)}
                  </td>
                  <td className="px-4 py-2.5">
                    {current === "owner" ? (
                      <span className="text-ink-2">Owner</span>
                    ) : (
                      <select
                        value={current}
                        aria-label={`Role for ${p.name}`}
                        onChange={(e) => {
                          const v = e.target.value as WorkspaceRole
                          setRoles((r) => ({ ...r, [p.id]: v }))
                          addAudit({
                            actor: "tom",
                            verb: "changed role of",
                            object: `${p.name} to ${ROLE_LABEL[v].toLowerCase()}`,
                            category: "admin",
                          })
                          toast.success(
                            `${p.name.split(" ")[0]} is now ${ROLE_LABEL[v].toLowerCase() === "admin" ? "an admin" : "a member"}`,
                          )
                        }}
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
        Showing {list.length} of {MEMBER_COUNT}. The rest are synced from your directory.
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-rule bg-paper-raised sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl font-normal">Invite people</DialogTitle>
            <DialogDescription>
              They’ll sign in with your SSO. Each person connects their own email.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={invite} className="grid gap-3">
            <label className="grid gap-1.5 text-[13px] font-medium">
              Email addresses
              <textarea
                value={emails}
                onChange={(e) => setEmails(e.target.value)}
                rows={3}
                placeholder="name@halcyon.io, another@halcyon.io"
                className="rounded-md border border-rule-strong bg-paper-raised px-3 py-2 text-[13px] font-normal outline-none focus-visible:border-ink"
              />
            </label>
            <label className="grid gap-1.5 text-[13px] font-medium">
              Role
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as WorkspaceRole)}
                className={fieldClass}
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <button
              type="submit"
              className="mt-2 h-9 rounded-md bg-ink text-[13px] font-medium text-paper hover:opacity-90"
            >
              Send invites
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
