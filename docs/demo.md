# The product prototype

A clickable, end-to-end version of Muse for demos: sign up with Google, set up a
workspace, connect tools (including Microsoft Teams), then use every part of the product.
Nothing is integrated for real — sign-in, OAuth consent, syncing, the answer engine and the
action executor are simulated over one consistent fictional company, Halcyon — but each
piece sits behind the same seams the real product will use.

## Running it for a demo

```bash
pnpm --filter @muse/web build
pnpm --filter @muse/web start      # http://localhost:3000
```

Use the production build when presenting: `pnpm dev` compiles each page on first visit,
which shows as a pause. The API (`apps/api`) isn’t needed; only the landing page’s waitlist
form uses it.

To start over for the next audience: user menu (bottom left) → **Reset the demo**.

If answers look thin or keep saying “I couldn’t find that”, check two things:

- **How many tools are connected.** The walkthrough assumes all seven recommended ones; with
  fewer, Muse answers only from what is there and says what’s missing. Ask and Connections
  both offer *Connect the rest* / *Connect all recommended*.
- **Who the answer is for.** The chip under the question box stays on the last audience you
  picked. A channel (highlighted, e.g. `# launch-atlas`) limits answers to what everyone in it
  can open; switch back to *Only you*, or use *Ask just me instead* on the answer.

## A ten-minute walkthrough

1. **Landing → Get started.** Continue with Google, pick *Tom Becker* (or “Use another
   account” to sign in as yourself — you take Tom’s seat as COO), accept the consent screen.
2. **Onboarding.** Role → workspace (Halcyon, US) → **Connect tools**: connect Microsoft
   Teams by hand to show the consent screen, the channel picker and the first sync, then
   *Connect all recommended*. Privacy shows exclusions and what is never read. Finish on
   **Muse is reading** and click *Why did Atlas slip to Oct 14?*.
3. **Ask.** Watch the steps, then open **Inside Muse**: access check, search, ranking,
   writing. Hover a citation. Approve the proposed slide comment — it runs once, with a key,
   and lands in the audit log.
4. **The permission rule** (Ask, empty state, *See the permission rule at work*):
   - *Salaries, as the support intern* — Muse abstains. Only the admin preview reveals what
     was hidden, in the inspector, never in the answer.
   - *Atlas, answered in #launch-atlas* — same question, fewer sources; the board deck and the
     meeting transcript drop out because not all 18 people can open them.
   - *Pellam, in the shared Teams channel* — only what the customer can also see.
   - On any answer, **Share → a channel**: Muse refuses if a source isn’t open to everyone there.
5. **Knowledge → Atlas.** Drag the *What we knew* slider back to Sep 10: the launch date
   returns to Sep 30 with Oct 14 as an undecided proposal.
6. **Conflicts → Free trial length.** *Verify the answer*, then ask “How long is the free
   trial?” — it comes back instantly as a verified answer with an owner and expiry.
7. **Actions.** The blocked prompt-injection email: blocked by hard rules, and its content
   stays in Marcus’s mailbox even for the workspace owner.
8. **Settings → Action policies.** Set *HubSpot notes* to *Automatic inside Halcyon*, then ask
   “Prep me for the Acme renewal call”: the note runs by rule instead of waiting.
9. **Connections → Microsoft Teams**, **Briefs** (change the daily limit and watch what’s
   held back), **Insights**, **Settings → Access** (the permission lens) and **Audit log →
   Export CSV** round it off.

## How it’s built

| Piece | Where | Stands in for |
| --- | --- | --- |
| Session, workspace, connections | three cookies; `src/lib/demo/session*.ts`, `server-actions.ts` | WorkOS AuthKit, `POST /v1/workspaces`, OAuth callbacks |
| Route guard | `src/proxy.ts` | the same, with real sessions |
| The index | `src/lib/demo/corpus.ts` (~70 documents, each with its ACL) | chunks in Postgres + pgvector |
| Permissions | `src/lib/demo/access.ts` | principals and closure (architecture.md §6.3, §8) |
| Answers | `src/lib/demo/engine/` → `POST /api/ask` (server-sent events) | retrieval + Claude, proxied from the API |
| Memory | `src/lib/demo/knowledge.ts` | entities, facts, conflicts, verified answers (§6.5) |
| Actions | `src/lib/demo/actions.ts`, `actions-client.ts` | proposals, policies and the executor (§12) |
| What a person does in the demo | `src/lib/demo/store.ts` (localStorage) | Server Actions against the API |

The engine is deterministic. Scripted scenarios cover the questions a demo is likely to
hit, but every sentence names its sources and is dropped (or swapped for an alternative)
when the readers can’t all open them; anything unscripted goes through a small BM25 search
over the same permission filter, and questions nothing covers get an honest “couldn’t find
it”. `src/lib/demo/engine/plan.test.ts` checks the audience rule for every question, asker
and audience combination.

The browser never receives documents the signed-in person can’t open: pages get only the
facts, events and citations that survive the filter on the server.
