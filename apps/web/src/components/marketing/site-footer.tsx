import { site } from "@/lib/site"

import { navItems } from "./nav"
import { Container } from "./primitives"

export function SiteFooter() {
  return (
    <footer className="border-t border-rule">
      <Container className="grid grid-cols-12 gap-x-4 gap-y-10 py-14 sm:gap-x-8">
        <div className="col-span-12 md:col-span-5">
          <p className="font-serif text-[1.625rem] leading-none tracking-[-0.025em]">{site.name}</p>
          <p className="mt-4 max-w-[30ch] text-ink-2">Shared memory for your company.</p>
        </div>

        <nav aria-label="Footer" className="col-span-6 md:col-span-3">
          <p className="font-mono text-xs tracking-[0.08em] text-ink-3 uppercase">On this page</p>
          <ul className="mt-4 space-y-2.5 text-[15px] text-ink-2">
            {navItems.map((item) => (
              <li key={item.href}>
                <a href={item.href} className="transition-colors hover:text-ink">
                  {item.label}
                </a>
              </li>
            ))}
            <li>
              <a href="#access" className="transition-colors hover:text-ink">
                Request access
              </a>
            </li>
          </ul>
        </nav>

        <div className="col-span-12 sm:col-span-6 md:col-span-4">
          <p className="font-mono text-xs tracking-[0.08em] text-ink-3 uppercase">Colophon</p>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
            Set in Newsreader, Archivo and IBM Plex Mono. In Greek myth the Muses were the daughters
            of Mnemosyne, the goddess of memory. The name seemed right.
          </p>
        </div>
      </Container>
      <Container>
        <div className="flex flex-wrap justify-between gap-4 border-t border-rule py-6 font-mono text-xs text-ink-3">
          <span>© 2026 {site.name}</span>
          <span>Early access</span>
        </div>
      </Container>
    </footer>
  )
}
