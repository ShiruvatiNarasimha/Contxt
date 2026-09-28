import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { WaitlistState } from "@/app/(marketing)/actions"

// The Server Action runs on the server; here it is a stand-in that returns what the
// real one returns for a bad address.
const joinWaitlist = vi.fn<(previous: WaitlistState, data: FormData) => Promise<WaitlistState>>()
vi.mock("@/app/(marketing)/actions", () => ({
  joinWaitlist: (...a: [WaitlistState, FormData]) => joinWaitlist(...a),
}))

const { WaitlistForm } = await import("./waitlist-form")

afterEach(() => {
  cleanup()
  joinWaitlist.mockReset()
})

describe("WaitlistForm", () => {
  it("shows the server’s error next to the field and keeps what was typed", async () => {
    joinWaitlist.mockResolvedValue({
      status: "invalid",
      errors: { email: "That address doesn’t look right. Could you check it?" },
      values: { email: "priya@", company: "Halcyon" },
    })
    render(<WaitlistForm />)

    await userEvent.type(screen.getByLabelText("Work email"), "priya@")
    await userEvent.click(screen.getByRole("button", { name: "Request access" }))

    const email = await screen.findByLabelText("Work email")
    const message = await screen.findByText("That address doesn’t look right. Could you check it?")
    expect(email.getAttribute("aria-invalid")).toBe("true")
    expect(email.getAttribute("aria-describedby")).toBe(message.id)
    expect((email as HTMLInputElement).value).toBe("priya@")
  })

  it("confirms without a page reload when the address is accepted", async () => {
    joinWaitlist.mockResolvedValue({ status: "success" })
    render(<WaitlistForm />)
    await userEvent.type(screen.getByLabelText("Work email"), "priya@halcyon.io")
    await userEvent.click(screen.getByRole("button", { name: "Request access" }))
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      expect.stringContaining("You’re on the list."),
    )
  })
})
