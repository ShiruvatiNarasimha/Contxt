"use client"

import { useInView } from "motion/react"
import { useState, type RefObject } from "react"

import { useDemoClock, usePrefersReducedMotion } from "../live-demo/use-demo-clock"

/**
 * The clock behind every scripted figure below the hero. Each figure is a pure
 * function of `t`; this hook only decides what `t` is.
 *
 * - It advances only while `root` is on screen and the reader hasn’t paused it.
 * - It stops at `stopAt`, a gate where the figure waits for the reader to click
 *   something (approve, verify…), or at `end`.
 * - Under reduced motion it sits wherever it would stop, so the figure shows its
 *   settled state and every click still moves the story on, just without motion.
 */
export function usePlayhead(root: RefObject<Element | null>, end: number, stopAt: number = end) {
  const inView = useInView(root, { margin: "-15% 0px -15% 0px" })
  const reduced = usePrefersReducedMotion()
  const [time, setTime] = useState(0)
  const [paused, setPaused] = useState(false)

  const limit = Math.min(end, stopAt)
  const playing = inView && !paused && !reduced && time < limit
  useDemoClock(playing, setTime)

  return {
    t: reduced ? limit : Math.min(time, limit),
    reduced,
    playing,
    paused,
    /** Waiting at a gate for the reader, as opposed to finished. */
    waiting: !reduced && time >= limit && limit < end,
    done: reduced ? limit >= end : time >= end,
    restart() {
      setTime(0)
      setPaused(false)
    },
    seek(ms: number) {
      setTime(ms)
      setPaused(false)
    },
    togglePause() {
      setPaused((p) => !p)
    },
  }
}

export type Playhead = ReturnType<typeof usePlayhead>

/** 0–1 progress of `t` through [start, end]. */
export function progress(t: number, start: number, end: number) {
  if (end <= start) return t >= end ? 1 : 0
  return Math.min(1, Math.max(0, (t - start) / (end - start)))
}
