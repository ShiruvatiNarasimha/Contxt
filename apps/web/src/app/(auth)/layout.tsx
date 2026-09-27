import Link from "next/link"

import { AuthShowcase } from "@/components/auth/showcase"
import { site } from "@/lib/site"

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex min-h-dvh flex-col px-5 py-6 sm:px-10 lg:px-14">
        <Link
          href="/"
          className="w-fit font-serif text-[1.625rem] leading-none tracking-[-0.025em] text-ink"
          aria-label={`${site.name}, home`}
        >
          {site.name}
        </Link>
        <main className="flex flex-1 items-center py-10">
          <div className="mx-auto w-full max-w-[400px]">{children}</div>
        </main>
        <p className="font-mono text-[11px] text-ink-3">
          © 2026 {site.name} ·{" "}
          <Link href="/#security" className="hover:text-ink">
            Security
          </Link>{" "}
          ·{" "}
          <Link href="/#faq" className="hover:text-ink">
            FAQ
          </Link>
        </p>
      </div>
      <AuthShowcase />
    </div>
  )
}
