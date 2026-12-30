import { Page, PageHeader } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { splitQuote } from "@/lib/mail/inbox";
import { myThread, type FanFacts, type MessageRow } from "@/lib/mail/inboxStore";
import { mySender } from "@/lib/mail/store";
import { deleteThread, markUnread } from "../actions";
import { dayOf, full } from "../when";
import { AnswerBox, DeleteButton, MarkRead } from "./Controls";

export const metadata: Metadata = { title: "Conversation" };

export default function ThreadPage({ params }: PageProps<"/inbox/[id]">) {
  return (
    <Page>
      <Suspense fallback={<LoadingState label="Loading" />}>
        <Body params={params} />
      </Suspense>
    </Page>
  );
}

async function Body({ params }: { params: PageProps<"/inbox/[id]">["params"] }) {
  const { id } = await params;
  const [found, { sender }] = await Promise.all([myThread(id), mySender()]);
  if (!found) notFound();
  const { thread, messages, fan } = found;
  return (
    <>
      <PageHeader title={thread.name ?? thread.email} back={{ href: "/inbox", label: "Inbox" }}
        actions={
          <>
            <form action={markUnread.bind(null, id)}>
              <Button type="submit" variant="ghost">
                Mark as new
              </Button>
            </form>
            <form action={deleteThread.bind(null, id)}>
              <DeleteButton />
            </form>
          </>
        }
      />
      {thread.unread && <MarkRead thread={id} />}
      <div className="max-w-4xl space-y-6">
        <p className="text-sm text-muted-foreground">
          <span className="break-all">{thread.email}</span>, {about(fan)}
        </p>
        <ol className="mt-4 space-y-3">
          {messages.map((m, i) => (
            <Message key={m.id} m={m} subject={m.direction === "in" && m.subject !== messages.slice(0, i).findLast((x) => x.direction === "in")?.subject ? m.subject : ""} />
          ))}
        </ol>
        {sender?.seen ? <AnswerBox thread={id} name={thread.name} from={sender.seen} paused={!!sender.paused_at} /> : <p className="mt-4 text-sm text-muted-foreground">You can&apos;t answer from here right now. The Inbox isn&apos;t switched on.</p>}
      </div>
    </>
  );
}

const about = (fan: FanFacts | null) => (!fan ? "not on your list" : [fan.city, fan.unsubscribed_at ? `left your list ${dayOf(fan.unsubscribed_at)}` : `on your list since ${dayOf(fan.created_at)}`].filter(Boolean).join(", "));

function Message({ m, subject }: { m: MessageRow; subject: string }) {
  const mine = m.direction === "out";
  const { said, quoted } = mine ? { said: m.body, quoted: "" } : splitQuote(m.body);
  return (
    <li className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
      <article className={`max-w-[88%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${mine ? "rounded-br-md bg-foreground/12" : "rounded-bl-md bg-card ring-1 ring-foreground/[0.08]"}`}>
        {subject && <p className="mb-1 text-xs font-medium text-muted-foreground">{subject}</p>}
        {said ? <p className="break-words whitespace-pre-wrap">{said}</p> : !m.files.length && <p className="text-muted-foreground">This email had no words in it.</p>}
        {m.files.length > 0 && (
          <ul className="mt-2 space-y-1">
            {m.files.map((f) => (
              <li key={f.id}>
                <a href={`/inbox/file/${m.id}/${f.id}`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium break-all underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
                  <Paperclip className="mr-1 inline size-3.5" aria-hidden />{f.name}
                </a>
              </li>
            ))}
          </ul>
        )}
        {quoted && (
          <details className="mt-2 text-sm text-muted-foreground">
            <summary className="cursor-pointer text-xs">The email they answered</summary>
            <p className="mt-2 border-l-2 border-border pl-3 break-words whitespace-pre-wrap">{quoted}</p>
          </details>
        )}
      </article>
      {!m.verified && <p className="mt-1 max-w-[88%] rounded-md bg-warn/12 px-2 py-1 text-xs text-foreground">We couldn&apos;t check this really came from them. Be careful with links, files and requests for money.</p>}
      <p className="mt-1 px-1 text-xs text-muted-foreground">
        {full(m.created_at)}
        {m.status === "sending" && ". We're not sure this went, so check before you send it again."}
      </p>
    </li>
  );
}
