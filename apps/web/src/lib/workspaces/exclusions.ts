// Exclusions people type during setup, in the sample company’s naming: Slack
// channels by name and Drive folders by path. (Real tools offer their own list of
// channels and folders when they connect, so nothing needs parsing there.)

export type Exclusion = {
  provider: "slack" | "google"
  kind: "channel" | "folder"
  external_id: string
  label: string
}

/** “#channel” or “Drive › Folder”, the way the sample company names them. */
export function parseExclusion(raw: string): Exclusion | null {
  const value = raw.trim().replace(/\s+/g, " ")
  if (/^#[a-z0-9][a-z0-9._-]{0,79}$/i.test(value)) {
    const channel = value.toLowerCase()
    return { provider: "slack", kind: "channel", external_id: channel, label: channel }
  }
  const folder = value.replace(/^Drive\s*(?:›|>|\/)\s*/i, "")
  if (folder !== value && folder.length > 0 && folder.length <= 190) {
    const label = `Drive › ${folder}`
    return { provider: "google", kind: "folder", external_id: label, label }
  }
  return null
}
