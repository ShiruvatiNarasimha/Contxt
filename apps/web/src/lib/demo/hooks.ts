// Small client hooks for the prototype’s sense of time.
import { useEffect, useSyncExternalStore, type Dispatch, type SetStateAction } from "react"

let now = typeof window === "undefined" ? 0 : Date.now()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!timer) {
    timer = setInterval(() => {
      now = Date.now()
      for (const l of listeners) l()
    }, 1000)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }
}

/** Wall-clock milliseconds, ticking once a second. 0 during server render and hydration. */
export function useNow() {
  return useSyncExternalStore(
    subscribe,
    () => now,
    () => 0,
  )
}

/**
 * Advances `setTime` by real elapsed milliseconds on every animation frame while
 * `running`. Frames are capped at 100 ms so a background tab doesn’t jump ahead.
 */
export function useTicker(running: boolean, setTime: Dispatch<SetStateAction<number>>) {
  useEffect(() => {
    if (!running) return
    let frame = 0
    let last = performance.now()
    const tick = (t: number) => {
      const elapsed = Math.min(t - last, 100)
      last = t
      setTime((v) => v + elapsed)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [running, setTime])
}

export function easeOut(p: number) {
  const x = Math.min(1, Math.max(0, p))
  return 1 - Math.pow(1 - x, 3)
}
