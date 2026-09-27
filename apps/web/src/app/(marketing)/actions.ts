"use server"

import { z } from "zod"

const WaitlistInput = z.object({
  email: z.email("Enter an email address we can reach you at.").max(320),
  company: z.string().max(200, "That’s longer than any company name we know.").optional(),
})

type Values = { email: string; company: string }

export type WaitlistState =
  | { status: "idle" }
  | { status: "success" }
  | { status: "invalid"; errors: { email?: string; company?: string }; values: Values }
  | { status: "error"; message: string; values: Values }

// Server-only: the browser never talks to the API directly.
const API_URL = process.env.MUSE_API_URL ?? "http://localhost:8000"

export async function joinWaitlist(
  _previous: WaitlistState,
  formData: FormData,
): Promise<WaitlistState> {
  const values: Values = {
    email: String(formData.get("email") ?? "").trim(),
    company: String(formData.get("company") ?? "").trim(),
  }

  // Honeypot. People never see this field; form-filling bots do. Pretend it worked.
  if (String(formData.get("website") ?? "") !== "") {
    return { status: "success" }
  }

  const parsed = WaitlistInput.safeParse({
    email: values.email,
    company: values.company || undefined,
  })
  if (!parsed.success) {
    const { fieldErrors } = z.flattenError(parsed.error)
    return {
      status: "invalid",
      errors: { email: fieldErrors.email?.[0], company: fieldErrors.company?.[0] },
      values,
    }
  }

  try {
    const response = await fetch(`${API_URL}/v1/waitlist`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...parsed.data, source: "landing" }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    })

    if (response.status === 202) {
      return { status: "success" }
    }
    if (response.status === 422) {
      return {
        status: "invalid",
        errors: { email: "That address doesn’t look right. Could you check it?" },
        values,
      }
    }
    console.error("waitlist: unexpected API response", { status: response.status })
  } catch (error) {
    console.error("waitlist: API unreachable", { error: String(error) })
  }

  return {
    status: "error",
    message: "Something went wrong on our side. Please try again in a minute.",
    values,
  }
}
