import { describe, expect, it } from "vitest"

import {
  MEMORY_END,
  atlasAfter,
  entityCount,
  memoryAt,
  momentEnd,
  momentStart,
  moments,
} from "./memory-script"

const plain = (m: (typeof moments)[number]) =>
  m.text.map((span) => (typeof span === "string" ? span : span.text)).join("")

describe("memory", () => {
  it("only learns facts whose evidence is in the source, word for word", () => {
    for (const m of moments) {
      for (const fact of m.facts) expect(plain(m)).toContain(fact.evidence)
    }
  })

  it("starts with nothing read and nothing remembered", () => {
    const f = memoryAt(0)
    expect(f.remembered).toBe(0)
    expect(f.moments.every((s) => s === "pending")).toBe(true)
    expect(f.stages.every((s) => s === "pending")).toBe(true)
  })

  it("reads one moment at a time, one stage at a time", () => {
    moments.forEach((m, i) => {
      expect(memoryAt(momentStart(i)).active).toBe(i)
      expect(memoryAt(momentEnd(i) - 1).moments[i]).toBe("active")
      expect(memoryAt(momentEnd(i)).moments[i]).toBe("done")
      for (let t = momentStart(i); t < momentEnd(i); t += 50) {
        const f = memoryAt(t)
        expect(f.stages.filter((s) => s === "active")).toHaveLength(1)
        expect(f.entities).toBeLessThanOrEqual(entityCount(m))
        expect(f.facts).toBeLessThanOrEqual(m.facts.length)
        expect(f.notes).toBeLessThanOrEqual(m.notes.length)
      }
    })
  })

  it("ends with every moment read and remembered", () => {
    const f = memoryAt(MEMORY_END)
    expect(f.done).toBe(true)
    expect(f.remembered).toBe(moments.length)
    expect(f.moments.every((s) => s === "done")).toBe(true)
  })

  it("keeps a proposal from replacing a decision", () => {
    const atlas = atlasAfter(3)
    expect(atlas.launch).toBe("Sep 30")
    expect(atlas.proposed).toBe("Oct 14")
    expect(atlas.was).toBeUndefined()
  })

  it("supersedes the old date once the new one is decided, and flags the stale deck", () => {
    const atlas = atlasAfter(4)
    expect(atlas.launch).toBe("Oct 14")
    expect(atlas.was).toBe("Sep 30")
    expect(atlas.proposed).toBeUndefined()
    expect(atlas.conflict).toBeDefined()
    expect(atlas.promise).toEqual({ text: "Dana: note to customers", done: false })
  })

  it("closes the promise when the note goes out", () => {
    const atlas = atlasAfter(moments.length)
    expect(atlas.promise?.done).toBe(true)
    expect(atlas.timeline.map((e) => e.id)).toEqual(moments.map((m) => m.id))
  })

  it("knows nothing before reading anything", () => {
    const atlas = atlasAfter(0)
    expect(atlas.owner).toBeUndefined()
    expect(atlas.launch).toBeUndefined()
    expect(atlas.timeline).toEqual([])
  })
})
