"use client"

import { useActionState } from "react"

import { joinWaitlist, type WaitlistState } from "@/app/(marketing)/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

const initialState: WaitlistState = { status: "idle" }

export function WaitlistForm() {
  const [state, formAction, pending] = useActionState(joinWaitlist, initialState)

  if (state.status === "success") {
    return (
      <div role="status" className="rounded-lg border border-rule bg-paper-raised p-6">
        <p className="font-serif text-[1.75rem] leading-tight tracking-[-0.01em]">
          You’re on the list.
        </p>
        <p className="mt-3 leading-relaxed text-ink-2">
          We’re bringing teams on in small groups. When there’s room for yours, you’ll hear from one
          of us directly — not from a drip campaign.
        </p>
      </div>
    )
  }

  const errors = state.status === "invalid" ? state.errors : {}
  const values = state.status === "invalid" || state.status === "error" ? state.values : null

  return (
    <form action={formAction} noValidate className="grid gap-5">
      {/* Honeypot: hidden from people and assistive tech, irresistible to bots. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="waitlist-email" className="text-sm font-medium">
          Work email
        </Label>
        <Input
          id="waitlist-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          placeholder="you@company.com"
          defaultValue={values?.email}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "waitlist-email-error" : undefined}
          className="h-11 rounded-md border-ink-3/75 bg-paper-raised px-3.5 text-base shadow-none"
        />
        {errors.email ? (
          <p id="waitlist-email-error" className="text-sm text-destructive">
            {errors.email}
          </p>
        ) : null}
      </div>

      <div className="grid gap-2">
        <Label htmlFor="waitlist-company" className="text-sm font-medium">
          Company <span className="font-normal text-ink-3">(optional)</span>
        </Label>
        <Input
          id="waitlist-company"
          name="company"
          type="text"
          autoComplete="organization"
          defaultValue={values?.company}
          aria-invalid={errors.company ? true : undefined}
          aria-describedby={errors.company ? "waitlist-company-error" : undefined}
          className="h-11 rounded-md border-ink-3/75 bg-paper-raised px-3.5 text-base shadow-none"
        />
        {errors.company ? (
          <p id="waitlist-company-error" className="text-sm text-destructive">
            {errors.company}
          </p>
        ) : null}
      </div>

      <Button type="submit" size="lg" disabled={pending} className="h-11 rounded-md text-[15px]">
        {pending ? "Sending…" : "Request access"}
      </Button>

      <p
        aria-live="polite"
        className={cn("text-sm", state.status === "error" ? "text-destructive" : "text-ink-3")}
      >
        {state.status === "error"
          ? state.message
          : "We’ll only use this to contact you about access."}
      </p>
    </form>
  )
}
