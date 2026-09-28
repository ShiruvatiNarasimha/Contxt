import type { Metadata } from "next"

import { AskView } from "@/components/app/ask/ask-view"
import { getAudiences, getConversation } from "@/lib/server/app"

export async function generateMetadata({
  params,
}: PageProps<"/[workspace]/ask/[id]">): Promise<Metadata> {
  const { workspace, id } = await params
  const conversation = await getConversation(workspace, id)
  return { title: conversation?.title ?? "Ask Luno" }
}

export default async function ConversationPage({ params }: PageProps<"/[workspace]/ask/[id]">) {
  const { workspace, id } = await params
  const [conversation, choices] = await Promise.all([
    getConversation(workspace, id),
    getAudiences(workspace),
  ])
  return <AskView conversationId={id} initial={conversation} choices={choices} />
}
