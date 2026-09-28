import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"

import { Container, SectionLabel } from "./primitives"

const questions = [
  {
    q: "How is this different from enterprise search?",
    a: "Search returns documents and leaves the reading to you. Luno reads them, connects them to the people and decisions involved, keeps track of how things changed, and answers with sources. When you let it, it can act on the answer too: draft the reply, file the ticket, set the reminder.",
  },
  {
    q: "Which tools does it connect to?",
    a: "Slack, Gmail, Google Drive, Google Calendar, Notion, Linear, GitHub, Jira and HubSpot, with more on the way. There’s also an API, and an MCP server so assistants like Claude, ChatGPT and Cursor can use Luno’s memory with your permissions.",
  },
  {
    q: "What does Luno do when it doesn’t know?",
    a: "It says so. If nothing you can open answers the question, Luno tells you it couldn’t find it. It doesn’t guess, and it never hints at documents you can’t see. When sources disagree, it tells you which one is current and why.",
  },
  {
    q: "Does Luno train AI models on our data?",
    a: "No. Your data is used to answer your team’s questions and for nothing else. We only work with model providers that contractually agree not to train on it or retain it.",
  },
  {
    q: "Can it send messages on my behalf?",
    a: "Only if you allow it, and only for the kinds of actions you choose. By default Luno drafts and waits. Anything that would reach a customer, a partner or a public channel always needs a person to approve it, and every action is logged with who said yes.",
  },
  {
    q: "What happens when someone loses access to something?",
    a: "Luno checks permissions against the source on every question, and access changes sync within minutes. If someone is removed from a Drive folder or a private channel, Luno stops using it in their answers too.",
  },
  {
    q: "Will it interrupt me all day?",
    a: "No. Each person sets a daily limit and quiet hours, and Luno only sends what clears the bar. Most days, that’s a short morning brief. Things that belong to someone else go to them, not to you.",
  },
  {
    q: "How long does setup take?",
    a: "Connecting your tools takes a few minutes. Useful answers start within the hour; a full history can take up to a day for a large workspace, and you can ask questions while it catches up.",
  },
]

export function Faq() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="scroll-mt-16 border-t border-rule py-20 sm:py-28"
    >
      <Container className="grid grid-cols-12 gap-x-4 gap-y-10 sm:gap-x-8">
        <div className="col-span-12 lg:col-span-3 lg:pt-3">
          <SectionLabel index="06">Questions</SectionLabel>
        </div>
        <div className="col-span-12 md:col-span-4 lg:col-span-3">
          <h2
            id="faq-title"
            className="font-serif text-[clamp(2rem,3.4vw,2.75rem)] leading-[1.05] tracking-[-0.02em]"
          >
            Fair questions.
          </h2>
        </div>
        <div className="col-span-12 md:col-span-8 lg:col-span-6">
          <Accordion type="single" collapsible className="border-t border-rule">
            {questions.map((item, i) => (
              <AccordionItem key={item.q} value={`q-${i}`} className="border-rule">
                <AccordionTrigger className="rounded-none py-5 text-[1.0625rem] font-normal hover:no-underline [&>svg]:text-ink-3 [&[data-state=open]]:text-ink">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="max-w-[60ch] pb-6 text-[15px] leading-relaxed text-ink-2">
                  {item.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </Container>
    </section>
  )
}
