import { useEffect, useSyncExternalStore, type Dispatch, type SetStateAction } from "react"

/**
 * Advances `setTime` by real elapsed milliseconds on every animation frame while
 * `running` is true. Frames are capped at 100 ms so a backgrounded tab resumes
 * where it left off instead of jumping to the end.
 */
export function useDemoClock(running: boolean, setTime: Dispatch<SetStateAction<number>>) {
  useEffect(() => {
    if (!running) return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const elapsed = Math.min(now - last, 100)
      last = now
      setTime((t) => t + elapsed)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [running, setTime])
}

const REDUCED = "(prefers-reduced-motion: reduce)"

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(REDUCED)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

/**
 * Reduced-motion preference that is safe to hydrate: the server snapshot is
 * `false`, and React re-renders with the real value right after hydration.
 */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  )
}
