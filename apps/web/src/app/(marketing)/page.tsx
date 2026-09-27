import { Access } from "@/components/marketing/access"
import { Faq } from "@/components/marketing/faq"
import { Hero } from "@/components/marketing/hero"
import { HowItWorks } from "@/components/marketing/how-it-works"
import { Proactive } from "@/components/marketing/proactive"
import { Problem } from "@/components/marketing/problem"
import { Security } from "@/components/marketing/security"
import { SourcesLine } from "@/components/marketing/sources-line"
import { Surfaces } from "@/components/marketing/surfaces"

export default function LandingPage() {
  return (
    <>
      <Hero />
      <SourcesLine />
      <Problem />
      <HowItWorks />
      <Surfaces />
      <Proactive />
      <Security />
      <Faq />
      <Access />
    </>
  )
}
