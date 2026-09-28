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
