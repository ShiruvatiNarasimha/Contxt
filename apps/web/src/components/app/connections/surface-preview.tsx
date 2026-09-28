// What Luno looks like inside Slack and Teams: a static preview on the connection page,
// using the same answers the engine gives in those audiences.
import { HashIcon, LockIcon, UsersIcon } from "lucide-react"

import { directory } from "@/lib/demo/people"

import { AppIcon, TeamsMark } from "../common/logos"
import { Panel, PanelHeader } from "../common/page"
import { Avatar, LunoMark } from "../common/person"

function Cite({ n }: { n: number }) {
  return <sup className="ml-px font-mono text-[10px] text-signal">{n}</sup>
}

export function TeamsPreview() {
  return (
    <Panel>
      <PanelHeader title="Luno in Teams" meta="how it answers in a shared channel" />
      <div className="p-4">
        <div className="overflow-hidden rounded-lg border border-rule">
          <div className="flex items-center justify-between gap-3 border-b border-rule bg-paper px-3.5 py-2">
            <span className="flex min-w-0 items-center gap-2 text-[13px]">
              <TeamsMark className="size-4" />
              <span className="truncate font-semibold">Pellam × Halcyon</span>
              <span className="text-ink-3">›</span>
              <span className="truncate">Rollout</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rule px-2 py-0.5 font-mono text-[10px] text-ink-3">
              <UsersIcon className="size-3" strokeWidth={2} />6 · 2 external
            </span>
          </div>
          <div className="space-y-4 bg-paper-raised px-4 py-4 text-[13px]">
            <div className="flex gap-3">
              <Avatar person={directory.rafael} size="md" />
              <div className="min-w-0">
                <p className="flex items-center gap-2">
                  <span className="font-semibold">Rafael Souza</span>
                  <span className="rounded border border-rule px-1 font-mono text-[9px] tracking-[0.06em] text-ink-3 uppercase">
                    Pellam
                  </span>
                  <span className="font-mono text-[11px] text-ink-3">09:21</span>
                </p>
                <p className="mt-0.5 text-ink-2">
                  <span className="rounded bg-signal-soft px-1 text-signal">@Luno</span> what’s our
                  rollout window, and what’s still open before it?
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <LunoMark size="md" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <span className="font-semibold">Luno</span>
                  <span className="rounded border border-rule px-1 font-mono text-[9px] tracking-[0.06em] text-ink-3 uppercase">
                    App
                  </span>
                  <span className="font-mono text-[11px] text-ink-3">09:21</span>
                </p>
                <div className="mt-1.5 rounded-md border border-rule bg-paper px-3 py-2.5 leading-relaxed text-ink">
                  <p>
                    The proposed window is <strong className="font-semibold">Oct 19–23</strong>, the
                    week after Atlas ships
                    <Cite n={1} />. Two things are open, both raised at the QBR: Entra ID SSO with
                    group sync, and EU residency in the order form
                    <Cite n={2} />. Grace will confirm both in writing by Oct 9<Cite n={1} />.
                  </p>
                  <ol className="mt-2.5 space-y-1 border-t border-rule pt-2 font-mono text-[11px] text-ink-3">
                    <li className="flex items-center gap-2">
                      <span className="text-signal">1</span>
                      <AppIcon app="teams" className="size-3" />
                      Rollout · window, Sep 21
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="text-signal">2</span>
                      <AppIcon app="teams" className="size-3" />
                      Pellam QBR · transcript, Sep 15
                    </li>
                  </ol>
                </div>
                <p className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
                  <LockIcon className="size-3" strokeWidth={2} />
                  Only from what all 6 people here can see, Pellam included. Internal tickets stay
                  out.
                </p>
              </div>
            </div>
          </div>
        </div>
        <ul className="mt-4 grid grid-cols-1 gap-2 text-[13px] sm:grid-cols-3">
          {["Answers when @mentioned", "Briefs in a Teams chat", "Approvals as adaptive cards"].map(
            (t) => (
              <li key={t} className="rounded-md border border-rule bg-paper px-3 py-2 text-ink-2">
                {t}
              </li>
            ),
          )}
        </ul>
      </div>
    </Panel>
  )
}

export function SlackPreview() {
  return (
    <Panel>
      <PanelHeader title="Luno in Slack" meta="answers in the thread, with sources" />
      <div className="p-4">
        <div className="overflow-hidden rounded-lg border border-rule">
          <div className="flex items-center justify-between gap-3 border-b border-rule bg-paper px-3.5 py-2 text-[13px]">
            <span className="flex items-center gap-1.5 font-semibold">
              <HashIcon className="size-3.5 text-ink-3" strokeWidth={2.25} />
              deal-acme
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ink-3">
              <UsersIcon className="size-3" strokeWidth={2} />3
            </span>
          </div>
          <div className="space-y-4 bg-paper-raised px-4 py-4 text-[13px]">
            <div className="flex gap-3">
              <Avatar person={directory.marcus} size="md" />
              <div>
                <p className="flex items-center gap-2">
                  <span className="font-semibold">Marcus Oyelaran</span>
                  <span className="font-mono text-[11px] text-ink-3">09:30</span>
                </p>
                <p className="mt-0.5 text-ink-2">
                  <span className="rounded bg-signal-soft px-1 text-signal">@Luno</span> what did we
                  promise Acme on SSO pricing?
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <LunoMark size="md" />
              <div className="min-w-0">
                <p className="flex items-center gap-2">
                  <span className="font-semibold">Luno</span>
                  <span className="rounded border border-rule px-1 font-mono text-[9px] tracking-[0.06em] text-ink-3 uppercase">
                    App
                  </span>
                </p>
                <p className="mt-0.5 leading-relaxed text-ink">
                  Order form v3 includes SSO at the Team price if the renewal is countersigned by
                  Oct 30
                  <Cite n={1} />.
                </p>
                <p className="mt-1.5 flex items-center gap-2 font-mono text-[11px] text-ink-3">
                  <AppIcon app="docs" className="size-3" /> 1 · Acme order form v3 (draft)
                </p>
                <p className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
                  <LockIcon className="size-3" strokeWidth={2} />
                  Anything not everyone here can open is left out.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Panel>
  )
}
