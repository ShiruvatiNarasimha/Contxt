import type { Metadata } from "next"

import { AuthPanel } from "@/components/auth/auth-panel"
import { getAuthMode, readFlash } from "@/lib/auth/config"

export const metadata: Metadata = { title: "Create your account" }

export default async function SignUpPage() {
  const [auth, flash] = await Promise.all([getAuthMode(), readFlash()])
  return <AuthPanel mode="signup" auth={auth} flash={flash} />
}
