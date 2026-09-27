"use client"

import { useLayoutEffect, useRef, type RefObject, type UIEvent } from "react"

/**
 * Keeps a scrolling pane on its newest content as a figure plays, unless the
 * reader has scrolled up to look at something. `key` changes whenever the
 * content may have grown (the playhead is enough).
 */
export function useFollow(paneRef: RefObject<HTMLElement | null>, key: unknown) {
  const stickRef = useRef(true)

  useLayoutEffect(() => {
    const el = paneRef.current
    if (el && stickRef.current) el.scrollTop = el.scrollHeight
  }, [paneRef, key])

  return {
    onScroll(event: UIEvent<HTMLElement>) {
      const el = event.currentTarget
      stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
    },
    /** Follow again from the top, e.g. on replay. */
    reset() {
      stickRef.current = true
    },
  }
}
