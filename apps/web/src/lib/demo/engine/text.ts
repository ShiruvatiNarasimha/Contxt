// Tokenizing for the fake index: lowercase, fold typography, drop stopwords, and a light
// suffix-stripping stemmer. Crude, deterministic, and good enough to find the right
// documents in a corpus of a few dozen.

const STOPWORDS = new Set(
  (
    "a an and are as at be been being but by can could did do does doing for from had has have " +
    "having how i if in into is it its it’s just me my of on or our ours please should so some " +
    "tell than that the their them then there these they this those to too us was we were what " +
    "when where which while who whom why will with would you your yours about any anything " +
    "luno hey hi know give show let get got need needs want wants find look looking still also " +
    "again right now there’s thats that’s whats what’s"
  ).split(" "),
)

// Words that mean the same thing for search purposes.
const SYNONYMS: Record<string, string[]> = {
  slip: ["move", "delay", "date", "launch"],
  delay: ["move", "slip", "date"],
  late: ["move", "slip", "date"],
  push: ["move", "slip", "date"],
  launch: ["ship", "date"],
  ship: ["launch"],
  salary: ["comp", "band", "pay"],
  pay: ["comp", "band", "salary"],
  compensation: ["comp", "band", "salary"],
  comp: ["band", "salary"],
  trial: ["trial"],
  sso: ["saml", "entra", "scim"],
  saml: ["sso"],
  refund: ["refund"],
  oncall: ["on", "call", "page", "incident"],
  incident: ["page", "postmortem"],
  retry: ["retries", "queue"],
  queue: ["retry"],
  http2: ["http"],
  customer: ["acme", "pellam", "orbit"],
  deal: ["renewal", "hubspot"],
  renewal: ["deal", "renew"],
  renew: ["renewal"],
  contract: ["order", "form"],
  price: ["pricing", "discount"],
  pricing: ["price", "trial", "discount"],
  discount: ["pricing"],
  hire: ["hiring"],
  hiring: ["hire", "headcount"],
}

export function fold(text: string) {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/http\/2/g, "http2")
}

export function stem(word: string) {
  let w = word
  if (w.endsWith("'s")) w = w.slice(0, -2)
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y"
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3)
  if (w.length > 4 && w.endsWith("ed") && !w.endsWith("eed")) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith("es") && /(ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us"))
    return w.slice(0, -1)
  return w
}

/** Every token, stemmed, stopwords included (for trigger matching). */
export function rawTokens(text: string) {
  return fold(text)
    .split(/[^a-z0-9#$%]+/)
    .filter(Boolean)
    .map(stem)
}

/** Content tokens: stemmed, without stopwords. */
export function tokens(text: string) {
  return rawTokens(text).filter((t) => !STOPWORDS.has(t) && t.length > 1)
}

/** Query tokens plus their synonyms, deduplicated. */
export function expand(query: string) {
  const base = tokens(query)
  const out = new Set(base)
  for (const t of base) for (const s of SYNONYMS[t] ?? []) out.add(stem(s))
  return { base, all: [...out] }
}

/** A small stable hash, for deterministic “timings” per question. */
export function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The first sentence of a passage, for list answers. */
export function firstSentence(text: string) {
  const match = text.match(/^(.+?[.!?])(\s|$)/)
  return (match ? match[1] : text).trim()
}
