import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { splitQuote } from "@/lib/mail/inbox";
import { myThread, type FanFacts, type MessageRow } from "@/lib/mail/inboxStore";
import { mySender } from "@/lib/mail/store";
import { deleteThread, markUnread } from "../actions";
import { dayOf, full } from "../when";
import { AnswerBox, DeleteButton, MarkRead } from "./Controls";

export const metadata: Metadata = { title: "Conversation · Funnel Builder" };

export default function ThreadPage({ params }: PageProps<"/inbox/[id]">) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <Suspense fallback={<p className="p-4 text-sm text-zinc-500">Loading…</p>}>
        <Body params={params} />
      </Suspense>
    </main>
  );
}

async function Body({ params }: { params: PageProps<"/inbox/[id]">["params"] }) {
  const { id } = await params;
  const [found, { sender }] = await Promise.all([myThread(id), mySender()]);
  if (!found) notFound();
  const { thread, messages, fan } = found;
  return (
    <>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/inbox" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Inbox
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{thread.name ?? thread.email}</h1>
        <form action={markUnread.bind(null, id)}>
          <button type="submit" className="rounded-md px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100">
            Mark as new
          </button>
        </form>
        <form action={deleteThread.bind(null, id)}>
          <DeleteButton />
        </form>
      </header>
      {thread.unread && <MarkRead thread={id} />}
      <div className="mx-auto max-w-3xl p-4">
        <p className="text-sm text-zinc-600">
          <span className="break-all">{thread.email}</span> · {about(fan)}
        </p>
        <ol className="mt-4 space-y-3">
          {messages.map((m, i) => (
            <Message key={m.id} m={m} subject={m.direction === "in" && m.subject !== messages.slice(0, i).findLast((x) => x.direction === "in")?.subject ? m.subject : ""} />
          ))}
        </ol>
        {sender?.inbox ? <AnswerBox thread={id} name={thread.name} from={sender.inbox} paused={!!sender.paused_at} /> : <p className="mt-4 text-sm text-zinc-600">You can&apos;t answer from here right now. The Inbox isn&apos;t switched on.</p>}
      </div>
    </>
  );
}

const about = (fan: FanFacts | null) => (!fan ? "not on your list" : [fan.city, fan.unsubscribed_at ? `left your list ${dayOf(fan.unsubscribed_at)}` : `on your list since ${dayOf(fan.created_at)}`].filter(Boolean).join(" · "));

function Message({ m, subject }: { m: MessageRow; subject: string }) {
  const mine = m.direction === "out";
  const { said, quoted } = mine ? { said: m.body, quoted: "" } : splitQuote(m.body);
  return (
    <li className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
      <article className={`max-w-[88%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${mine ? "bg-blue-600 text-white" : "border border-zinc-200 bg-white"}`}>
        {subject && <p className="mb-1 text-xs font-medium text-zinc-500">{subject}</p>}
        {said ? <p className="break-words whitespace-pre-wrap">{said}</p> : !m.files.length && <p className="text-zinc-500">This email had no words in it.</p>}
        {m.files.length > 0 && (
          <ul className="mt-2 space-y-1">
            {m.files.map((f) => (
              <li key={f.id}>
                <a href={`/inbox/file/${m.id}/${f.id}`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium break-all text-blue-700 hover:underline">
                  📎 {f.name}
                </a>
              </li>
            ))}
          </ul>
        )}
        {quoted && (
          <details className="mt-2 text-sm text-zinc-600">
            <summary className="cursor-pointer text-xs">The email they answered</summary>
            <p className="mt-2 border-l-2 border-zinc-200 pl-3 break-words whitespace-pre-wrap">{quoted}</p>
          </details>
        )}
      </article>
      {!m.verified && <p className="mt-1 max-w-[88%] rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">We couldn&apos;t check this really came from them. Be careful with links, files and requests for money.</p>}
      <p className="mt-1 px-1 text-xs text-zinc-500">
        {full(m.created_at)}
        {m.status === "sending" && " · not sure this went, so check before you send it again"}
      </p>
    </li>
  );
}
