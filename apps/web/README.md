# @luno/web

Next.js 16 (App Router, Turbopack, React Compiler) + Tailwind CSS v4 + shadcn/ui (new-york, Radix).

```bash
pnpm dev          # http://localhost:3000
pnpm lint         # eslint, zero warnings allowed
pnpm typecheck    # next typegen + tsc
pnpm build        # production build
```

- Design tokens live in `src/app/globals.css` (palette → semantic tokens → Tailwind theme).
- Vendored shadcn/ui components live in `src/components/ui`. Add more with
  `pnpm dlx shadcn@latest add <name>`. Two local edits are marked with comments
  (`hooks/use-mobile.ts`, `SidebarMenuSkeleton`) — keep them when re-adding.
- Marketing sections live in `src/components/marketing`.
- Next.js 16 differs from older versions. Read `node_modules/next/dist/docs/` before
  using an API you haven't used in this repo (see `AGENTS.md`).

## Product prototype

`/signup` → onboarding → `/<workspace>` is a clickable prototype of the whole product over
fixed demo data (Halcyon). It lives in `src/lib/demo` (data, answer engine, session),
`src/app/(auth)`, `src/app/onboarding`, `src/app/(app)/[workspace]` and `src/components/app`.
See [docs/demo.md](../../docs/demo.md) for the walkthrough and how each piece maps to the
real architecture.
