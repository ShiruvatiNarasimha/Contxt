import { createHash, randomBytes } from "node:crypto"

/** RFC 7636 PKCE pair: the verifier stays in a sealed cookie; the challenge goes to WorkOS. */
export function pkcePair() {
  const verifier = randomBytes(32).toString("base64url")
  const challenge = createHash("sha256").update(verifier).digest("base64url")
  return { verifier, challenge }
}

/** An unguessable value tying the redirect back from WorkOS to this browser. */
export function randomState() {
  return randomBytes(32).toString("base64url")
}
