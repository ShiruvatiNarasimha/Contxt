import type { Metadata } from "next"

import { AuthPanel } from "@/components/auth/auth-panel"
import { getAuthMode, readFlash } from "@/lib/auth/config"
import { safeNext } from "@/lib/server/seal"

export const metadata: Metadata = { title: "Sign in" }

export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  const { next } = await searchParams
  const [auth, flash] = await Promise.all([getAuthMode(), readFlash()])
  return <AuthPanel mode="signin" auth={auth} flash={flash} next={safeNext(next) ?? undefined} />
}
