// Public metadata for the documents a person can open — what pages need to show a
// citation (title, tool, link), never text they couldn’t open. Built on the server.
import { canOpen } from "./access"
import { docs, fillMe } from "./corpus"
import type { PersonId } from "./people"
import type { AppId } from "./providers"

export type DocMeta = {
  id: string
  app: AppId
  title: string
  location: string
  date: string
  url: string
  quote: string
  author: PersonId
}

export function docMetaFor(person: PersonId, meName: string): Record<string, DocMeta> {
  return Object.fromEntries(
    docs
      .filter((d) => canOpen(person, d.acl))
      .map((d) => [
        d.id,
        {
          id: d.id,
          app: d.app,
          title: fillMe(d.title, meName),
          location: fillMe(d.location, meName),
          date: d.date,
          url: d.url,
          quote: fillMe(d.quote, meName),
          author: d.author,
        },
      ]),
  )
}
