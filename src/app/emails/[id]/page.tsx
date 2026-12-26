import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { builderBase } from "@/app/connections/origin";
import { cityKey, topCities } from "@/lib/cities";
import { listMyFans } from "@/lib/fans";
import { renderMail } from "@/lib/mail/render";
import { canSend } from "@/lib/mail/run";
import { myEmail, myNotes, mySender, myStats } from "@/lib/mail/store";
import { linksTo, mySurveys } from "@/lib/surveys/store";
import { asked, sayWho } from "@/lib/surveys/who";
import { copyEmail, stopEmail } from "../actions";
import { Notes } from "../Notes";
import { Composer } from "./Composer";
import { KeepFresh } from "./KeepFresh";
import { Preview } from "./Preview";

export const metadata: Metadata = { title: "Email · Funnel Builder" };

export default function EmailPage({ params }: PageProps<"/emails/[id]">) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/emails" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Emails
        </Link>
        <h1 className="flex-1 text-base font-semibold">Email your fans</h1>
      </header>
      <div className="mx-auto max-w-5xl p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your email…</p>}>
          <Body params={params} />
        </Suspense>
      </div>
    </main>
  );
}

const n = (v: number) => v.toLocaleString("en-AU");
const when = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Australia/Sydney" });

async function Body({ params }: { params: PageProps<"/emails/[id]">["params"] }) {
  const { id } = await params;
  const [email, { sender, loginEmail }] = await Promise.all([myEmail(id), mySender()]);
  if (!email) notFound();

  if (email.status === "draft") {
    const [all, surveys, base] = await Promise.all([listMyFans(), mySurveys(), builderBase()]);
    const fans = all.filter((f) => !f.unsubscribedAt && f.reachable);
    return <Composer id={email.id} first={email} sender={sender} loginEmail={loginEmail} on={canSend()} everyone={fans.length} cities={topCities(fans)} surveys={linksTo(surveys, base)} asked={surveys.map(asked)} />;
  }

  const [stats, notes, surveys] = await Promise.all([myStats(), myNotes(email.id), email.who ? mySurveys() : []]);
  const s = stats.get(email.id);
  const city = email.city && topCities([{ city: email.city, unsubscribedAt: null }]).find((c) => c.key === cityKey(email.city))?.name;
  const sending = email.status === "sending";
  const mail = renderMail(
    { subject: email.subject, body: email.body, buttonLabel: email.button_label, buttonUrl: email.button_url },
    { fromName: sender?.from_name ?? "", replyTo: sender?.reply_to ?? "", address: sender?.address },
    { name: "Sam", unsubscribeUrl: "#" },
  );
  const numbers: [string, number, string][] = [
    ["Sent", s?.sent ?? 0, `of ${n(email.total)}`],
    ["Arrived", s?.delivered ?? 0, "in their inbox or spam folder"],
    ["Unsubscribed", s?.unsubscribed ?? 0, "after this email"],
    ["Marked as spam", s?.complained ?? 0, "never emailed again"],
    ["Dead addresses", s?.bounced ?? 0, "never emailed again"],
  ];
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_400px]">
      <div className="space-y-4">
        {sending && <KeepFresh />}
        <Notes notes={notes} />
        <section className="rounded-lg border border-zinc-200 bg-white p-4">
          <h2 className="text-lg font-semibold break-words">{email.subject}</h2>
          <p className="mt-1 text-sm text-zinc-600">
            {email.sent_at && when.format(new Date(email.sent_at))} · {city ? `Fans in ${city}` : email.who ? "Fans" : "Everyone"}
            {email.who && ` who said ${sayWho(email.who, surveys.map(asked))}`}
          </p>
          <p role="status" className="mt-3 text-sm">
            {sending
              ? sender?.paused_at
                ? `Paused. ${n(s?.waiting ?? 0)} still to go.`
                : `Sending. ${n(s?.waiting ?? 0)} still to go.${email.total > 100 ? " Big sends go out in steps, so this takes a while. You can close this page." : ""}`
              : email.status === "stopped"
                ? "You stopped this one."
                : "All sent."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {sending && (
              <form action={stopEmail.bind(null, email.id)}>
                <button type="submit" className="rounded-md border border-red-300 px-3 py-2 text-sm font-medium text-red-800 hover:bg-red-50">
                  Stop sending
                </button>
              </form>
            )}
            <form action={copyEmail.bind(null, email.id)}>
              <button type="submit" className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50">
                Use these words again
              </button>
            </form>
          </div>
        </section>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {numbers.map(([label, value, note]) => (
            <div key={label} className="rounded-lg border border-zinc-200 bg-white p-4">
              <dt className="text-sm text-zinc-600">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{n(value)}</dd>
              <dd className="text-xs text-zinc-500">{note}</dd>
            </div>
          ))}
          {(s?.notSent ?? 0) > 0 && (
            <div className="rounded-lg border border-zinc-200 bg-white p-4">
              <dt className="text-sm text-zinc-600">Not sent</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{n(s!.notSent)}</dd>
              <dd className="text-xs text-zinc-500">stopped, or the fan left first</dd>
            </div>
          )}
        </dl>
      </div>
      <Preview html={mail.html} subject={mail.subject} from={sender?.from_name ?? ""} />
    </div>
  );
}
