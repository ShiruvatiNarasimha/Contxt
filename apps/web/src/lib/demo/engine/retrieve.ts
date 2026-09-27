// Hybrid-ish retrieval over the fake index: BM25 on title, text and location, plus a
// boost for documents about an entity the question names. The permission filter is
// applied inside the search — a caller cannot get a hit it isn’t allowed to see
// (CLAUDE.md non-negotiable 1).
import { docs, type Doc } from "../corpus"
import { entities, type Entity } from "../knowledge"
import { expand, fold, tokens } from "./text"

type Indexed = { doc: Doc; tf: Map<string, number>; len: number }

const K1 = 1.2
const B = 0.75

function aliasTokens(entityId: string) {
  const entity = entities.find((e) => e.id === entityId)
  return entity ? entity.aliases.flatMap((a) => tokens(a)) : tokens(entityId.replaceAll("-", " "))
}

const index: Indexed[] = docs.map((doc) => {
  const words = [
    ...tokens(doc.title),
    ...tokens(doc.title),
    ...tokens(doc.text),
    ...tokens(doc.location),
    ...doc.entities.flatMap(aliasTokens),
  ]
  const tf = new Map<string, number>()
  for (const w of words) tf.set(w, (tf.get(w) ?? 0) + 1)
  return { doc, tf, len: words.length }
})

const df = new Map<string, number>()
for (const item of index) for (const term of item.tf.keys()) df.set(term, (df.get(term) ?? 0) + 1)
const N = index.length
const avgLen = index.reduce((a, i) => a + i.len, 0) / N

function idf(term: string) {
  const n = df.get(term) ?? 0
  return Math.log(1 + (N - n + 0.5) / (n + 0.5))
}

const padded = (s: string) => ` ${fold(s).replace(/[^a-z0-9#-]+/g, " ")} `

/** Entities the question names, by alias. */
export function entitiesIn(question: string) {
  const q = padded(question)
  return entities.filter((e) => e.aliases.some((alias) => q.includes(` ${alias} `)))
}

/** Whether a document is about an entity: tagged with it, or naming it. */
export function mentions(doc: Doc, entity: Entity) {
  if (doc.entities.includes(entity.id)) return true
  const d = padded(`${doc.title} ${doc.text}`)
  return entity.aliases.some((alias) => d.includes(` ${alias} `))
}

export type Hit = { doc: Doc; score: number; matched: string[] }

export function search(question: string, allowed: (doc: Doc) => boolean, limit = 8) {
  const { base, all } = expand(question)
  const named = new Set(entitiesIn(question).map((e) => e.id))
  const scored: Hit[] = []
  let matchedAny = 0

  for (const item of index) {
    let score = 0
    const matched: string[] = []
    for (const term of all) {
      const f = item.tf.get(term)
      if (!f) continue
      const weight = base.includes(term) ? 1 : 0.45
      score += weight * idf(term) * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * item.len) / avgLen)))
      matched.push(term)
    }
    if (item.doc.entities.some((e) => named.has(e))) score += 1.6
    if (score <= 0) continue
    matchedAny++
    // The permission check happens here, before a hit exists.
    if (!allowed(item.doc)) continue
    scored.push({ doc: item.doc, score, matched })
  }

  scored.sort((a, b) => b.score - a.score || b.doc.date.localeCompare(a.doc.date))
  const top = scored[0]?.score ?? 1
  return {
    hits: scored.slice(0, limit).map((h) => ({ ...h, score: h.score / top })),
    /** Everything that matched, before the permission filter: never shown to the asker. */
    matchedBeforeFilter: matchedAny,
    visibleMatches: scored.length,
  }
}
