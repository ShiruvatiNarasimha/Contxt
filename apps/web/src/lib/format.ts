// Formatting for real timestamps (ISO 8601 with a zone, as the API returns them).
// The prototype’s fixed demo clock lives in lib/demo/time.ts; this is the real one.

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function startOfDay(ms: number) {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** "Sep 11", or "Sep 11, 2025" outside the current year. */
export function shortDate(iso: string, now = Date.now()) {
  const d = new Date(iso)
  const base = `${MONTHS[d.getMonth()]} ${d.getDate()}`
  return d.getFullYear() === new Date(now).getFullYear() ? base : `${base}, ${d.getFullYear()}`
}

/** "Just now", "12 min ago", "2 h ago", "Yesterday", "Tue" within a week, then "Sep 11". */
export function relativeTime(iso: string, now = Date.now()) {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ""
  const minutes = Math.floor((now - then) / 60_000)
  if (minutes < 0) return shortDate(iso, now)
  if (minutes < 1) return "Just now"
  if (minutes < 60) return `${minutes} min ago`
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000)
  if (days === 0) return `${Math.floor(minutes / 60)} h ago`
  if (days === 1) return "Yesterday"
  if (days < 7) return WEEKDAYS[new Date(then).getDay()]
  return shortDate(iso, now)
}

/** "Fri, Sep 11, 14:32" in the viewer’s timezone. */
export function dateTime(iso: string) {
  const d = new Date(iso)
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${hh}:${mm}`
}

/**
 * An instant as a wall-clock string in `timeZone` ("2026-09-23T16:02"), the form the
 * workspace screens format and compare. Falls back to UTC for an unknown zone.
 */
export function wallClock(iso: string, timeZone: string | null | undefined) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date)
  } catch {
    return wallClock(iso, "UTC")
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00"
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`
}
