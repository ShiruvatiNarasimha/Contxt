// Server-side filters that apply the derived-data rule for the signed-in person: a fact,
// event, decision or conflict is shown only if they can open its source (and the source’s
// tool is connected). Pages pass only the survivors to the browser.
import { canOpen } from "./access"
import { docById } from "./corpus"
import { conflicts, decisions, entities, type Entity } from "./knowledge"
import { appConnector, type ConnectorId } from "./providers"

export function makeVisible(connected: ConnectorId[]) {
  const on = new Set(connected)
  return (docId: string) => {
    const doc = docById[docId]
    return Boolean(doc) && on.has(appConnector[doc.app]) && canOpen("tom", doc.acl)
  }
}

export function visibleEntity(entity: Entity, visible: (id: string) => boolean): Entity {
  return {
    ...entity,
    facts: entity.facts.filter((f) => visible(f.source)),
    timeline: entity.timeline.filter((e) => visible(e.source)),
    related: entity.related.filter(visible),
  }
}

export function visibleEntities(visible: (id: string) => boolean) {
  return entities.map((e) => visibleEntity(e, visible))
}

export function visibleDecisions(visible: (id: string) => boolean) {
  return decisions.filter((d) => visible(d.source))
}

export function visibleConflicts(visible: (id: string) => boolean) {
  return conflicts.filter((c) => visible(c.current.source) && visible(c.stale.source))
}
