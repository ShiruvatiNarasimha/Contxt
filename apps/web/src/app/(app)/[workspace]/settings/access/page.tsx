import type { Metadata } from "next"

import { AccessSettings, type Lens } from "@/components/app/settings/access-settings"
import {
  canOpen,
  describeAcl,
  groupsOf,
  INDEX_TOTAL,
  openCount,
  shareOpen,
} from "@/lib/demo/access"
import { docs, fillMe } from "@/lib/demo/corpus"
import { peopleFor, readSession } from "@/lib/demo/session"
import type { PersonId } from "@/lib/demo/people"
import type { AppId } from "@/lib/demo/providers"

export const metadata: Metadata = { title: "Access" }

const PEOPLE: PersonId[] = ["sam", "marcus", "priya", "dana", "nadia", "tom"]

export default async function AccessPage({ params }: PageProps<"/[workspace]/settings/access">) {
  const { workspace: slug } = await params
  const { session, workspace } = await readSession(slug)
  const people = peopleFor(session)
  const lens: Partial<Record<PersonId, Lens>> = {}
  for (const id of PEOPLE) {
    const apps = [...new Set(docs.map((d) => d.app))] as AppId[]
    lens[id] = {
      groups: groupsOf(id).map((g) => ({
        label: g.id === "all" ? `Everyone at ${workspace?.name ?? "Halcyon"}` : g.label,
        source: g.source,
        kind: g.kind,
      })),
      share: shareOpen(id),
      openCount: openCount(id),
      byApp: apps
        .map((app) => {
          const inApp = docs.filter((d) => d.app === app)
          return { app, open: inApp.filter((d) => canOpen(id, d.acl)).length, total: inApp.length }
        })
        .sort((a, b) => b.total - a.total),
      // Only what the viewing admin can open themselves is ever listed.
      hidden: docs
        .filter((d) => canOpen("tom", d.acl) && !canOpen(id, d.acl))
        .map((d) => ({
          title: fillMe(d.title, people.tom.name),
          app: d.app,
          audience: describeAcl(d.acl, workspace?.name),
        })),
    }
  }
  return <AccessSettings lens={lens} total={INDEX_TOTAL} />
}
