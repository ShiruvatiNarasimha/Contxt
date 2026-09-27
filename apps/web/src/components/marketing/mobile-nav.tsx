"use client"

import { MenuIcon, XIcon } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { site } from "@/lib/site"

import type { NavItem } from "./nav"
import { CtaLink } from "./primitives"

export function MobileNav({ items }: { items: readonly NavItem[] }) {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="Open menu"
        className="-mr-2 inline-flex size-10 items-center justify-center rounded-md text-ink hover:bg-paper-sunken md:hidden"
      >
        <MenuIcon className="size-5" strokeWidth={1.75} />
      </SheetTrigger>
      {/* Own close button: the stock one styles `focus:` (rings on mouse click too). */}
      <SheetContent side="top" showCloseButton={false} className="border-rule bg-background pb-8">
        <SheetHeader className="flex-row items-center justify-between px-5 pt-3 pb-3">
          <SheetTitle className="font-serif text-2xl font-normal tracking-[-0.02em]">
            {site.name}
          </SheetTitle>
          <SheetDescription className="sr-only">Site navigation</SheetDescription>
          <SheetClose
            aria-label="Close menu"
            className="-mr-2 inline-flex size-10 items-center justify-center rounded-md text-ink hover:bg-paper-sunken"
          >
            <XIcon className="size-5" strokeWidth={1.75} />
          </SheetClose>
        </SheetHeader>
        <nav aria-label="Mobile">
          <ul className="divide-y divide-rule border-y border-rule">
            {items.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block px-5 py-4 font-serif text-[1.375rem] tracking-[-0.01em]"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="grid gap-3 px-5 pt-6">
          <CtaLink href="/signup" onClick={() => setOpen(false)} className="w-full">
            Get started
          </CtaLink>
          <Link
            href="/signin"
            onClick={() => setOpen(false)}
            className="inline-flex h-11 items-center justify-center rounded-md border border-rule-strong text-[15px] font-medium text-ink"
          >
            Sign in
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  )
}
