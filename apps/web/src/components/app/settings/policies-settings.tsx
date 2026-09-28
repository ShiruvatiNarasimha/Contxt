"use client"

import { ShieldCheckIcon } from "lucide-react"
import { toast } from "sonner"

import { HARD_RULES, MODE_LABEL, policyKinds, type PolicyMode } from "@/lib/demo/actions"
import { addAudit, setState, useStore } from "@/lib/demo/store"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { useAppSession } from "../shell/session-context"
import { fieldClass, SettingsHeader } from "./section"

const MODES: PolicyMode[] = ["off", "ask", "auto_internal", "auto"]

export function PoliciesSettings() {
  const { people, workspace } = useAppSession()
  const overrides = useStore((s) => s.policies)

  return (
    <div>
      <SettingsHeader
        title="Action policies"
        description="What Luno may do on its own. By default it drafts and waits. “Automatic inside” only ever applies when every recipient is inside the company."
      />
      <div className="mt-5 overflow-x-auto rounded-lg border border-rule bg-paper-raised">
        <table className="w-full min-w-[620px] text-[13px]">
          <thead>
            <tr className="border-b border-rule text-left text-xs text-ink-3">
              <th className="px-4 py-2.5 font-medium">Kind of action</th>
              <th className="px-4 py-2.5 font-medium">Rule</th>
              <th className="px-4 py-2.5 font-medium">Set by</th>
            </tr>
          </thead>
          <tbody>
            {policyKinds.map((p) => {
              const mode = overrides[p.kind] ?? p.mode
              return (
                <tr key={p.kind} className="border-b border-rule last:border-b-0">
                  <td className="px-4 py-3">
                    <p className="flex items-center gap-2 font-medium">
                      <AppIcon app={p.app} className="size-3.5" />
                      {p.label}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-3">{p.detail}</p>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={mode}
                      aria-label={`Rule for ${p.label}`}
                      onChange={(e) => {
                        const v = e.target.value as PolicyMode
                        setState((s) => ({ ...s, policies: { ...s.policies, [p.kind]: v } }))
                        addAudit({
                          actor: "tom",
                          verb: "set",
                          object: `policy “${p.label}” to ${MODE_LABEL[v].replace("Halcyon", workspace.name)}`,
                          category: "policy",
                        })
                        toast.success(
                          `${p.label}: ${MODE_LABEL[v].replace("Halcyon", workspace.name)}`,
                          {
                            description:
                              v === "auto" || v === "auto_internal"
                                ? p.canBeExternal
                                  ? "Anything that reaches outside the company still needs a person."
                                  : "New proposals of this kind run as soon as they’re made."
                                : v === "off"
                                  ? "Luno won’t propose this kind of action."
                                  : "Luno drafts and waits for a yes.",
                          },
                        )
                      }}
                      className={cn(fieldClass, "w-60")}
                    >
                      {MODES.map((m) => (
                        <option key={m} value={m}>
                          {MODE_LABEL[m].replace("Halcyon", workspace.name)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-3">
                    {overrides[p.kind] ? "You, just now" : people[p.setBy].name}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-6 rounded-lg border border-rule bg-paper p-5">
        <p className="flex items-center gap-2 text-[13px] font-semibold">
          <ShieldCheckIcon className="size-4 text-ok" strokeWidth={1.75} />
          Hard rules no policy can change
        </p>
        <ol className="mt-3 space-y-2 text-[13px] text-ink-2">
          {HARD_RULES.map((r, i) => (
            <li key={r} className="flex gap-3">
              <span className="font-mono text-[11px] text-ink-3 tabular-nums">
                {String(i + 1).padStart(2, "0")}
              </span>
              {r.replace("Halcyon", workspace.name)}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
