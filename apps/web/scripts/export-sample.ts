// Exports the Halcyon sample company (people, groups, channels, documents with their
// ACLs, and what Luno “already knows” about them) as JSON for the API’s sample
// connector. The web’s demo modules stay the single source of truth for the story;
// run this whenever they change:
//
//   pnpm --filter @luno/web export:sample
//
// Output: apps/api/src/muse_api/connectors/sample/halcyon.json (deterministic).
import { writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { audiences, groups } from "../src/lib/demo/access"
import { proposals } from "../src/lib/demo/actions"
import { auditEvents } from "../src/lib/demo/audit"
import { candidates } from "../src/lib/demo/briefs"
import { docs } from "../src/lib/demo/corpus"
import {
  commitments,
  conflicts,
  decisions,
  entities,
  verifiedAnswers,
} from "../src/lib/demo/knowledge"
import { directory } from "../src/lib/demo/people"
import { appConnector } from "../src/lib/demo/providers"
import { DEMO_NOW } from "../src/lib/demo/time"

const out = fileURLToPath(
  new URL("../../api/src/muse_api/connectors/sample/halcyon.json", import.meta.url),
)

const sample = {
  about:
    "Halcyon, a 124-person payments company, on Thursday, Sep 24, 2026. Generated from apps/web/src/lib/demo by scripts/export-sample.ts — edit those, not this file.",
  now: DEMO_NOW,
  timezone: "America/New_York",
  domain: "halcyon.io",
  me: "tom",
  people: Object.values(directory).map((p) => ({
    id: p.id,
    name: p.name,
    email: p.email,
    title: p.role,
    team: p.team,
    company: p.company ?? null,
    access: p.access,
    joined: p.joined,
    last_active: p.lastActive,
    expertise: p.expertise ?? [],
  })),
  groups: Object.entries(groups).map(([id, g]) => ({
    id,
    label: g.label,
    source: g.source,
    kind: g.kind,
    members: g.members,
  })),
  channels: Object.values(audiences).map((a) => ({
    id: a.id,
    label: a.label,
    surface: a.surface,
    detail: a.detail,
    members: a.members,
  })),
  app_connector: appConnector,
  documents: docs.map((d) => ({
    id: d.id,
    app: d.app,
    kind: d.kind,
    title: d.title,
    location: d.location,
    author: d.author,
    date: d.date,
    text: d.text,
    quote: d.quote,
    acl: d.acl,
    entities: d.entities,
    url: d.url,
    status: d.status ?? null,
    flagged: d.flagged ?? null,
  })),
  entities,
  decisions,
  conflicts,
  verified_answers: verifiedAnswers,
  commitments,
  actions: proposals,
  audit: auditEvents,
  brief_candidates: candidates,
}

writeFileSync(out, JSON.stringify(sample, null, 1) + "\n")
console.log(`wrote ${sample.documents.length} documents, ${sample.people.length} people → ${out}`)
