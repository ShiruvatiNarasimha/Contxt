import type { Metadata } from "next"

import { AuthPanel } from "@/components/auth/auth-panel"

export const metadata: Metadata = { title: "Sign in" }

export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  const { next } = await searchParams
  return (
    <AuthPanel
      mode="signin"
      next={typeof next === "string" && next.startsWith("/") ? next : undefined}
    />
  )
}
