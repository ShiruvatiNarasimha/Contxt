// The prototype runs on one fixed morning — Thursday, Sep 24, 2026, 09:12 — so every date
// in the demo data agrees with the weekday it claims and "3 days ago" means the same thing
// on every screen. Dates are wall-clock strings ("2026-09-11T14:32") in the workspace's
// timezone; they are parsed by hand so server and browser always format them identically.

export const DEMO_TODAY = "2026-09-24"
export const DEMO_NOW = "2026-09-24T09:12"

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

type Parts = { y: number; m: number; d: number; hh: number; mm: number }

export function parts(iso: string): Parts {
  const [date, time = "00:00"] = iso.split("T")
  const [y, m, d] = date.split("-").map(Number)
  const [hh, mm] = time.split(":").map(Number)
  return { y, m, d, hh: hh || 0, mm: mm || 0 }
}

/** Whole days since 1970-01-01 for the calendar date, ignoring time. */
export function dayNumber(iso: string) {
  const { y, m, d } = parts(iso)
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
}

/** Minutes since 1970-01-01 in wall-clock time, for ordering and differences. */
export function minuteNumber(iso: string) {
  const { hh, mm } = parts(iso)
  return dayNumber(iso) * 1440 + hh * 60 + mm
}

function weekdayIndex(iso: string) {
  const { y, m, d } = parts(iso)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function weekday(iso: string) {
  return WEEKDAYS[weekdayIndex(iso)]
}

export function weekdayLong(iso: string) {
  return WEEKDAYS_LONG[weekdayIndex(iso)]
}

/** "Sep 11" */
export function fmtDay(iso: string) {
  const { m, d } = parts(iso)
  return `${MONTHS[m - 1]} ${d}`
}

/** "Fri, Sep 11" */
export function fmtDate(iso: string) {
  return `${weekday(iso)}, ${fmtDay(iso)}`
}

/** "Fri, Sep 11, 2026" when the year differs from the demo year. */
export function fmtDateYear(iso: string) {
  const { y } = parts(iso)
  return y === parts(DEMO_TODAY).y ? fmtDate(iso) : `${fmtDate(iso)}, ${y}`
}

/** "Thursday, September 24" */
export function fmtLongDate(iso: string) {
  const { m, d } = parts(iso)
  return `${weekdayLong(iso)}, ${MONTHS_LONG[m - 1]} ${d}`
}

/** "14:32" */
export function fmtTime(iso: string) {
  const { hh, mm } = parts(iso)
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`
}

/** "Fri, Sep 11, 14:32" */
export function fmtDateTime(iso: string) {
  return `${fmtDate(iso)}, ${fmtTime(iso)}`
}

export function addDays(iso: string, days: number) {
  const { y, m, d } = parts(iso)
  const date = new Date(Date.UTC(y, m - 1, d + days))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate(),
  ).padStart(2, "0")}`
}

/**
 * Relative to the demo's "now": "Just now", "12 min ago", "2 h ago", "Yesterday",
 * "Tue" within the week, then "Sep 11".
 */
export function ago(iso: string, now: string = DEMO_NOW) {
  const minutes = minuteNumber(now) - minuteNumber(iso)
  const days = dayNumber(now) - dayNumber(iso)
  if (minutes < 0) return fmtDate(iso)
  if (minutes < 1) return "Just now"
  if (days === 0 && minutes < 60) return `${minutes} min ago`
  if (days === 0) return `${Math.floor(minutes / 60)} h ago`
  if (days === 1) return "Yesterday"
  if (days < 7) return weekday(iso)
  return fmtDateYear(iso)
}

/** "in 3 days", "today", "tomorrow", "3 days overdue". */
export function until(iso: string, now: string = DEMO_NOW) {
  const days = dayNumber(iso) - dayNumber(now)
  if (days === 0) return "today"
  if (days === 1) return "tomorrow"
  if (days > 1) return `in ${days} days`
  if (days === -1) return "1 day overdue"
  return `${-days} days overdue`
}

/** Real elapsed time for things that happen during the session ("Connected 2 min ago"). */
export function sinceMs(ms: number) {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 10) return "just now"
  if (seconds < 60) return `${seconds} s ago`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.round(hours / 24)} d ago`
}

export function greeting(now: string = DEMO_NOW) {
  const { hh } = parts(now)
  if (hh < 12) return "Good morning"
  if (hh < 18) return "Good afternoon"
  return "Good evening"
}
