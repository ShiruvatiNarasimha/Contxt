import type { Metadata } from "next"

import { AskView } from "@/components/app/ask/ask-view"

export const metadata: Metadata = { title: "Ask Muse" }

export default async function ConversationPage({ params }: PageProps<"/[workspace]/ask/[id]">) {
  const { id } = await params
  return <AskView conversationId={id} />
}
