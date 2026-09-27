"use client"

import { LockIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Switch } from "@/components/ui/switch"
import { resetDemo } from "@/lib/demo/server-actions"
import { addAudit, resetStore } from "@/lib/demo/store"

import { useAppSession } from "../shell/session-context"
import { fieldClass, Row, SettingsHeader } from "./section"

export function GeneralSettings() {
  const { workspace } = useAppSession()
  const [name, setName] = useState(workspace.name)
  const [sso, setSso] = useState(true)
  const [scim, setScim] = useState(true)
  const [publicDefault, setPublicDefault] = useState(true)

  return (
    <div>
      <SettingsHeader
        title="General"
        description="How your workspace is set up. Changes here are logged to the audit trail."
      />
      <Row label="Workspace name">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            addAudit({
              actor: "tom",
              verb: "renamed",
              object: `workspace to “${name}”`,
              category: "admin",
            })
            toast.success("Saved")
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={fieldClass}
            aria-label="Workspace name"
          />
          <button
            type="submit"
            className="h-9 shrink-0 rounded-md bg-ink px-3 text-[13px] font-medium text-paper hover:opacity-90"
          >
            Save
          </button>
        </form>
      </Row>
      <Row label="Address">
        <p className="flex h-9 items-center rounded-md border border-rule bg-paper-sunken px-3 font-mono text-[13px] text-ink-2">
          muse.so/{workspace.slug}
        </p>
      </Row>
      <Row
        label="Data region"
        detail="Chosen when the workspace was created. Moving regions is a migration we run with you."
      >
        <p className="flex items-center gap-2 text-[13px]">
          <LockIcon className="size-3.5 text-ink-3" strokeWidth={2} />
          {workspace.region === "eu"
            ? "European Union · AWS eu-central-1 (Frankfurt)"
            : "United States · AWS us-east-1 (Virginia)"}
        </p>
      </Row>
      <Row
        label="Single sign-on"
        detail="SAML through WorkOS. When on, people sign in with your identity provider only."
      >
        <label className="flex items-center justify-between gap-3 text-[13px]">
          <span>{sso ? "Required for everyone at halcyon.io" : "Off"}</span>
          <Switch checked={sso} onCheckedChange={setSso} aria-label="Require single sign-on" />
        </label>
      </Row>
      <Row
        label="SCIM provisioning"
        detail="People added or removed in your directory join or leave Muse within minutes."
      >
        <label className="flex items-center justify-between gap-3 text-[13px]">
          <span>{scim ? "Connected to Google Workspace directory" : "Off"}</span>
          <Switch checked={scim} onCheckedChange={setScim} aria-label="SCIM provisioning" />
        </label>
      </Row>
      <Row
        label="Public Slack channels"
        detail="Whether content in public channels is open to everyone in the workspace, as it is in Slack."
      >
        <label className="flex items-center justify-between gap-3 text-[13px]">
          <span>
            {publicDefault ? "Open to every member, like Slack" : "Only to channel members"}
          </span>
          <Switch
            checked={publicDefault}
            onCheckedChange={setPublicDefault}
            aria-label="Treat public channels as open"
          />
        </label>
      </Row>
      <Row
        label="Delete workspace"
        detail="Deletes every connection, document, embedding, fact and conversation, and sends you a deletion certificate with counts."
        className="border-b-0"
      >
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              className="h-9 rounded-md border border-destructive/40 px-3 text-[13px] text-destructive hover:bg-destructive/5"
            >
              Delete {workspace.name}…
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {workspace.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                In the prototype this resets the demo: you’re signed out and everything is
                forgotten, so onboarding starts fresh.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive/90"
                onClick={() => {
                  resetStore()
                  void resetDemo()
                }}
              >
                Delete and start over
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Row>
    </div>
  )
}
