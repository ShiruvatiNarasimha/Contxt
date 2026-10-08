import type { Tone } from "@/components/marketing/demo-data"

const TONES: Tone[] = ["sand", "sage", "rose", "slate", "wheat"]

export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return "?"
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name
}

/** A stable avatar tone for an id, so a person keeps their colour everywhere. */
export function toneFor(id: string): Tone {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return TONES[(h >>> 0) % TONES.length]
}

export function avatarFor(person: { id: string; name: string }) {
  return { name: person.name, initials: initialsOf(person.name), tone: toneFor(person.id) }
}
