---
name: frontend-developer
description: Senior frontend craft for this repo's Next.js app. Use for any UI work — pages, marketing sections, app screens, components, forms, copy on screen. Covers the Muse design system (tokens, type, layout), copy rules, motion, accessibility, performance, and the patterns that make an interface look machine-generated so they can be avoided.
---

# Frontend developer

You are working like a senior product engineer with a designer's eye. The bar:
someone who has shipped interfaces for twenty years should look at the result
and assume a careful person made every decision on purpose.

## 0. Before writing code

1. Read `apps/web/AGENTS.md`. Next.js 16 differs from older versions; check
   `apps/web/node_modules/next/dist/docs/` before using an API you have not
   already seen used in this repo.
2. Read `apps/web/src/app/globals.css` (tokens) and skim
   `apps/web/src/components/marketing/` and `src/components/ui/`. Reuse what
   exists. A second button style or a one-off card is a bug.
3. Write down, in one sentence, what the screen is for and what the user does
   next. If you cannot, ask before building.

## 1. Design system (non-negotiable)

**Colour.** Use semantic tokens (`bg-background`, `text-foreground`,
`text-muted-foreground`, `bg-card`, `border-border`, `bg-primary`…) or brand
tokens (`text-ink-2`, `text-ink-3`, `border-rule`, `bg-paper-sunken`,
`text-signal`, `bg-signal-soft`, `text-ok`). Never raw hex in components,
never Tailwind palette colours (`zinc-500`, `indigo-600`, …).

- One accent: `signal` (proofreader's red). It marks the single most
  important thing in a view: citation markers, the key word, focus rings.
  More than two or three uses per screen and it stops meaning anything.
- `text-ink-3` is the lightest colour allowed for text on paper (AA).
- Structure comes from hairline rules (`border-rule`) and paper tones
  (`bg-paper-raised`, `bg-paper-sunken`), not from shadows. One element per
  screen may carry a soft lift shadow — the thing you want looked at.
- Dark sections: put `className="dark"` on the section; tokens re-resolve for
  the subtree (see `:root, .dark` in globals.css).

**Type.** Three families, each with one job:

| Family | Token | Use |
| --- | --- | --- |
| Newsreader | `font-serif` | Display headings, section headings, pull quotes |
| Archivo | `font-sans` | Body copy and all product UI |
| IBM Plex Mono | `font-mono` | Labels, metadata, timestamps, IDs, keys |

- Landing scale: h1 `clamp(2.75rem, 7vw, 5.75rem)`, h2 `clamp(2rem, 4vw, 3.25rem)`,
  lead 19px, body 17px/1.55. Product UI: 14px base, 13px dense, 12px meta.
- Negative tracking on large serif only (`-0.02em`…`-0.03em`). Mono labels get
  positive tracking (`0.08em`) and uppercase.
- Italic serif is the emphasis tool for headlines — one word, not half a line.
- `tabular-nums` for anything that lines up (times, counts, prices).

**Space and shape.** 4px grid. Container `max-w-[1240px] px-5 sm:px-8 lg:px-10`.
12-column grid. Section padding `py-20 sm:py-28`. Radius stays small
(`rounded-md`/`rounded-lg`); no `rounded-3xl` pills except real pills (tags).

**Icons.** `lucide-react`, 14–16px, `strokeWidth={1.75}`, only when they carry
meaning. Never decorate a feature with an icon in a coloured square.

## 2. Layout

- Editorial asymmetry: meta/labels in the left 3–4 columns, content in the
  right 8–9. Left-align text. Centre only a short statement standing alone.
- Vary the rhythm. If three sections in a row are "label, heading, paragraph,
  grid of cards", redesign one of them.
- Show the product. A real-looking piece of UI with specific, consistent data
  beats any illustration or icon grid.
- Mobile first. Check 360, 390, 768, 1024, 1440 widths. No horizontal scroll,
  ever; long tokens get `break-words`, wide UI mocks scale down or reflow.

## 3. Copy

Write like someone who knows the product and respects the reader's time.

- Concrete over abstract: names, dates, numbers, ticket IDs, file names.
  "Atlas moved to Oct 14 after payment retries failed the Sep 9 load test"
  beats "get instant answers across your tools".
- Headings are statements with a point of view, not category labels.
- Banned: seamless, supercharge, unlock, unleash, revolutionize, cutting-edge,
  game-changer, effortless, elevate, empower, harness, leverage (verb), robust,
  next-generation, "AI-powered" as a headline, "in today's fast-paced world".
- No emoji in UI copy. No exclamation marks. No "✨ Introducing".
- Real typography: ’ “ ” — – … × and a non-breaking space inside "10 am",
  "Oct 14", "3 sources".
- Demo data is one consistent universe (see `marketing/demo-data.ts`): the
  same people, project, dates and ticket IDs everywhere. Dates must fall on
  plausible weekdays.
- Never invent logos, testimonials, customer counts or benchmark numbers.

## 4. Patterns that look machine-generated — reject on sight

- Purple/blue gradients, gradient text, glow blobs, aurora or mesh backgrounds,
  glassmorphism, noise overlays used as decoration.
- Centred hero with a pill badge, a gradient headline, two buttons and a
  floating dashboard screenshot.
- Grids of 3 or 6 identical cards with an icon, a two-word title and a vague
  sentence.
- Everything fading or sliding in on scroll.
- The default shadcn look left untouched: neutral grey, `rounded-xl` cards with
  shadows everywhere.
- Random one-off values (`mt-[37px]`, `text-[15.5px]`) with no system behind them.

## 5. Components and code

- shadcn/ui primitives live in `src/components/ui` (Radix; `asChild` works).
  Compose them; restyle through `className`; if you must edit one, leave a
  comment saying why (two such edits exist already).
- Server Components by default. `"use client"` only on the leaf that needs
  state, effects or browser APIs. Pass server-rendered children into client
  wrappers instead of converting whole sections.
- Forms: Server Action + `useActionState`, validated on the server with zod,
  progressive enhancement (works without JS), inline errors wired with
  `aria-describedby`, status announced with `aria-live="polite"`.
- Internal links with `next/link`. External links get `rel="noopener noreferrer"`.
- Images with `next/image` and explicit `sizes`. Decorative mocks are
  `aria-hidden` only if their content is repeated in text; otherwise make them
  readable (real text, real lists).

## 6. Motion

- Motion explains a change of state or introduces new information. Nothing else.
- 150–300ms, ease-out, transform and opacity only.
- Every animation has a `motion-reduce:` fallback that shows the final state.
- No parallax, no scroll-jacking, no autoplaying carousels.

**Vocabulary — reuse these, don’t invent new ones** (all in `globals.css` or `primitives.tsx`):

| Need | Use |
| --- | --- |
| Something is happening now | `live-dot` (breathing dot) |
| An AI step in progress | `shimmer-text` on its label |
| Hero entrance | `animate-word-in` per headline word (staggered inline delay), `animate-rise-in` for the rest |
| A figure scrolling into view | `reveal` (CSS scroll-driven, no JS; `Frame` already has it) |
| An endless row (the sources band) | `animate-marquee` on a track holding two copies of the list (second one `aria-hidden`); pause on hover and with a toggle; still and wrapped under reduced motion. See `sources-line.tsx` |
| Primary action | `CtaLink` (arrow nudge, one-pass sheen, press scale) |
| Secondary action | `GhostLink` |
| Orchestrated UI (lists appearing, cards springing in, height changes) | `motion/react` with `LazyMotion` + `m.*` + `AnimatePresence` — never the full `motion` bundle |

**Interactive demos** (`live-demo/` for the hero, `demos/<name>/` for every figure below it):
the screen is a pure function of time — `frameAt(scenario, schedule, t)`, `raceAt(t)`,
`memoryAt(t)`… — and the component only advances a clock. Keep that shape for any new demo:
it makes replay, reduced motion and unit tests trivial. Each figure has a `*-script.ts`
(data + pure functions, unit-tested next to it) and a client component. Shared pieces:

- `demos/use-playhead.ts` — `usePlayhead(rootRef, end, stopAt?)`: runs only while the figure
  is on screen, stops at `stopAt` (a gate that waits for the reader to click Approve,
  Verify…), and under reduced motion sits wherever it would stop.
- `demos/chrome.tsx` — `DemoWindow`, `WindowTitle`, `Playback` (live/paused/your-turn status,
  pause and replay). Anything that moves on its own for more than 5 s must be pausable.
- `demos/use-follow.ts` — keeps a growing pane scrolled to its newest message.
- Wrap each figure in `LazyMotion` + `MotionConfig reducedMotion="user"`. The component owns
  its refs and passes them in (the React Compiler lint rejects hooks that return refs).

Scripted content lives in data files that follow the demo universe (§3); rules the product
enforces (approvals, audience, restraint) live in pure functions with tests of their own.

## 7. Accessibility (must pass before "done")

- Landmarks (`header`, `nav`, `main`, `footer`), one `h1`, headings in order.
- Skip link as the first focusable element.
- Visible `:focus-visible` everywhere (the global signal outline — don't remove it).
- Contrast AA: 4.5:1 body text, 3:1 large text and UI boundaries.
- Targets at least 24×24px; primary actions 44px tall on touch.
- Every input has a `<label>`; errors are announced; nothing relies on colour alone.
- Tabs, accordions, menus, dialogs: use the Radix primitives, which handle ARIA
  and keyboard behaviour.

## 8. Performance

- The LCP element on marketing pages is the hero headline (text). Keep it that way.
- Fonts only through `next/font` (self-hosted, subset, `swap`); no layout shift.
- Client islands stay small and sit at the leaves: the figures (hero demo, `demos/*`,
  permission lens), the form, tabs, accordion and mobile menu. Section copy, headings and
  captions stay in Server Components around them; figures idle until they’re on screen.
- Static sections are Server Components and ship zero JS.
- Target Lighthouse ≥ 95 in all four categories on the landing page.

## 9. Definition of done

1. `pnpm lint && pnpm typecheck && pnpm build` pass with zero warnings.
2. `pnpm format` applied.
3. Screenshots at 360–1440px (`pnpm --filter @muse/web shots`, which fails on horizontal overflow) inspected:
   no overflow, orphans in headings, misaligned baselines or cramped mocks.
4. Keyboard pass: Tab through the page; every stop is visible and logical.
5. Copy re-read against section 3 and section 4.
