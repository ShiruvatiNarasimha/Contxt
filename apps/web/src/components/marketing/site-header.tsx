import Link from "next/link"

import { site } from "@/lib/site"

import { MobileNav } from "./mobile-nav"
import { navItems } from "./nav"
import { Container, CtaLink } from "./primitives"

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-background">
      <Container className="flex h-16 items-center justify-between gap-6">
        <Link
          href="/"
          className="font-serif text-[1.625rem] leading-none tracking-[-0.025em]"
          aria-label={`${site.name}, home`}
        >
          {site.name}
        </Link>

        <nav aria-label="Primary" className="hidden md:block">
          <ul className="flex items-center gap-8 text-sm text-ink-2">
            {navItems.map((item) => (
              <li key={item.href}>
                <a href={item.href} className="transition-colors hover:text-ink">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-1">
          <Link
            href="/signin"
            className="hidden h-9 items-center rounded-md px-3 text-sm text-ink-2 transition-colors hover:text-ink sm:inline-flex"
          >
            Sign in
          </Link>
          <CtaLink href="/signup" size="sm" className="hidden sm:inline-flex">
            Get started
          </CtaLink>
          <MobileNav items={navItems} />
        </div>
      </Container>
    </header>
  )
}
