import { ArrowRightIcon, LockIcon } from "lucide-react"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

import { Revocation } from "./demos/security/revocation"
import { ToolIcon } from "./live-demo/tool-icon"
import { PermissionLens } from "./permission-lens"
import { Container, FigCaption, SectionLabel } from "./primitives"

/**
 * Security, shown rather than listed: the permission check running live, then one
 * card per promise, each with the thing that proves it (a timeline, a log, a query).
 */
export function Security() {
  return (
    <section
      id="security"
      aria-labelledby="security-title"
      // `dark` re-resolves every token for this band only.
      className="dark scroll-mt-16 bg-background py-20 text-foreground sm:py-28"
    >
      <Container className="grid grid-cols-12 gap-x-4 gap-y-10 sm:gap-x-8">
        <div className="col-span-12 lg:col-span-3 lg:pt-3">
          <SectionLabel index="05">Security</SectionLabel>
        </div>
        <div className="col-span-12 lg:col-span-9">
          <h2
            id="security-title"
            className="max-w-[20ch] font-serif text-[clamp(2rem,4vw,3.25rem)] leading-[1.04] tracking-[-0.02em]"
          >
            If you can’t open it, Luno won’t tell you about it.
          </h2>
          <p className="mt-6 max-w-[40rem] text-[1.1875rem] leading-[1.55] text-ink-2">
            Permissions come from each source and are checked on every question, inside the search,
            before anything is read. In a channel, Luno answers only from what everyone there can
            open. Pick who’s asking, and where.
          </p>
        </div>

        <figure className="col-span-12">
          <PermissionLens />
          <FigCaption figure="5">
            One question about the Acme renewal. Each answer is built only from the sources every
            one of its readers can open in the tool they came from.
          </FigCaption>
        </figure>

        <ul className="col-span-12 mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Card
            className="md:col-span-2"
            title="Access follows the source, in minutes."
            body="Leave a channel or lose a folder and Luno stops using it for you straight away. Nothing waits for a nightly sync, and nothing needs re-indexing."
          >
            <Revocation />
          </Card>

          <Card
            title="Your data never trains a model."
            body="It answers your team’s questions and nothing else. The model providers we use are contractually bound not to train on it or keep it."
          >
            <div className="rounded-md border border-rule bg-paper-raised px-3.5 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-ink">Use workspace data to train AI models</span>
                <span
                  aria-label="Off"
                  role="img"
                  className="inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-rule-strong p-0.5"
                >
                  <span className="size-4 rounded-full bg-ink-3" />
                </span>
              </div>
              <p className="mt-2.5 flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
                <LockIcon aria-hidden className="size-3" strokeWidth={2} />
                Off for every workspace. No admin can turn it on.
              </p>
            </div>
          </Card>

          <Card
            title="Nothing is sent without a yes."
            body="Luno is read-only until you switch actions on. Anything that leaves the company needs a person, and every action is logged with who said yes."
          >
            <Log
              rows={[
                ["10:32:07", "Marcus Oyelaran approved", "email → Jordan Lee (Acme)"],
                ["10:33:02", "Luno flagged", "email from “Acme Accounts”"],
                ["14:10:44", "Tom Becker exported", "audit log, Sep 1–24"],
              ]}
            />
          </Card>

          <Card
            title="You decide what it reads."
            body="Exclude any channel, folder or person before a single message is read. Disconnect a source and everything Luno learned from it goes too."
          >
            <dl className="divide-y divide-rule rounded-md border border-rule bg-paper-raised text-[13px]">
              <Rule
                term={
                  <>
                    <ToolIcon tool="slack" mono className="size-3 text-ink-3" /> #people-ops
                  </>
                }
                value="Excluded"
              />
              <Rule
                term={
                  <>
                    <ToolIcon tool="googledrive" mono className="size-3 text-ink-3" /> Drive › Legal
                  </>
                }
                value="Excluded"
              />
              <Rule
                term={
                  <>
                    <ToolIcon tool="gmail" mono className="size-3 text-ink-3" /> Every inbox
                  </>
                }
                value="Owner only"
              />
              <Rule
                term={
                  <>
                    <ToolIcon tool="notion" mono className="size-3 text-ink-3" /> Disconnect Notion
                  </>
                }
                value="Deletes it all"
                signal
              />
            </dl>
          </Card>

          <Card
            title="Walled off from every other company."
            body="Each workspace is isolated in the database itself, not only in our code, and encrypted in transit and at rest."
          >
            <pre className="overflow-x-auto rounded-md border border-rule bg-paper-sunken px-3.5 py-3 font-mono text-[11px] leading-[1.7] text-ink-2">
              <span className="text-ink-3">-- every request, every job</span>
              {"\n"}set app.workspace_id = <span className="text-ok">&apos;halcyon&apos;</span>
              {"\n"}select … from chunks
              {"\n"} where acl &amp;&amp; :readers
              {"\n"}
              <span className="text-ink-3">-- rows from other workspaces: 0</span>
            </pre>
          </Card>
        </ul>

        <div className="col-span-12 flex flex-col gap-5 border-t border-rule pt-8 lg:flex-row lg:items-center lg:justify-between">
          <ul className="flex flex-wrap gap-2" aria-label="For your IT team">
            {[
              "SAML single sign-on",
              "SCIM provisioning",
              "Audit log export",
              "US or EU data residency",
              "TLS 1.2+ in transit",
              "AES-256 at rest",
            ].map((item) => (
              <li
                key={item}
                className="rounded-full border border-rule-strong px-3 py-1 font-mono text-[11px] tracking-[0.04em] text-ink-2"
              >
                {item}
              </li>
            ))}
          </ul>
          <a
            href="#access"
            className="group/review inline-flex shrink-0 items-center gap-2 text-[15px] text-ink transition-colors hover:text-signal"
          >
            Running a security review? Ask us for the overview and DPA
            <ArrowRightIcon
              aria-hidden
              className="size-4 transition-transform duration-200 group-hover/review:translate-x-0.5 motion-reduce:transition-none"
              strokeWidth={2}
            />
          </a>
        </div>
      </Container>
    </section>
  )
}

function Card({
  title,
  body,
  className,
  children,
}: {
  title: string
  body: string
  className?: string
  children: ReactNode
}) {
  return (
    <li
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border border-rule bg-paper-raised",
        className,
      )}
    >
      <div className="flex-1 border-b border-rule bg-paper p-4 sm:p-5">{children}</div>
      <div className="p-5">
        <h3 className="font-serif text-[1.25rem] leading-snug tracking-[-0.01em]">{title}</h3>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{body}</p>
      </div>
    </li>
  )
}

function Log({ rows }: { rows: [time: string, actor: string, object: string][] }) {
  return (
    <ol className="space-y-2 rounded-md border border-rule bg-paper-sunken px-3.5 py-3 font-mono text-[11px] leading-4">
      {rows.map(([time, actor, object]) => (
        <li key={time} className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-2">
          <span className="text-ink-3 tabular-nums">{time}</span>
          <span className="min-w-0">
            <span className="block text-ink">{actor}</span>
            <span className="block truncate text-ink-3">{object}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

function Rule({
  term,
  value,
  signal = false,
}: {
  term: ReactNode
  value: string
  signal?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2">
      <dt className="flex min-w-0 items-center gap-2 truncate text-ink-2">{term}</dt>
      <dd className={cn("shrink-0 font-mono text-[11px]", signal ? "text-signal" : "text-ink-3")}>
        {value}
      </dd>
    </div>
  )
}
