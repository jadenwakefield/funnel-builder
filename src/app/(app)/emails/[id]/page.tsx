import { Page, PageHeader } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import type { Metadata } from "next";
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

export const metadata: Metadata = { title: "Email" };

export default function EmailPage({ params }: PageProps<"/emails/[id]">) {
  return (
    <Page>
      <PageHeader title="Write to your fans" back={{ href: "/emails", label: "Emails" }} />
      <div className="space-y-6">
        <Suspense fallback={<LoadingState label="Loading your email" />}>
          <Body params={params} />
        </Suspense>
      </div>
    </Page>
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
    return <Composer id={email.id} first={email} sender={sender} loginEmail={loginEmail} on={canSend()} readers={fans.map((f) => ({ id: f.id, name: f.name, email: f.email, code: f.code, country: f.country, city: cityKey(f.city) }))} surveys={linksTo(surveys, base)} asked={surveys.map(asked)} />;
  }

  const [stats, notes, surveys] = await Promise.all([myStats(), myNotes(email.id), email.who ? mySurveys() : []]);
  const s = stats.get(email.id);
  const city = email.city && topCities([{ city: email.city, unsubscribedAt: null }]).find((c) => c.key === cityKey(email.city))?.name;
  const names = new Intl.DisplayNames(["en-AU"], { type: "region" });
  const to = email.fans.length
    ? `to ${email.fans.length === 1 ? "one fan" : `${n(email.fans.length)} fans you picked`}`
    : city
      ? `to fans in ${city}`
      : email.countries.length
        ? `to fans in ${email.countries.length > 3 ? `${email.countries.length} countries` : email.countries.map((c) => names.of(c) ?? c).join(", ")}`
        : email.who
          ? "to fans"
          : "to everyone";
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
    ...((s?.notSent ?? 0) > 0 ? [["Not sent", s!.notSent, "stopped, or the fan left first"] as [string, number, string]] : []),
  ];
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_400px]">
      <div className="space-y-4">
        {sending && <KeepFresh />}
        <Notes notes={notes} />
        <section className="rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-4">
          <h2 className="text-lg font-semibold break-words">{email.subject}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {email.sent_at && when.format(new Date(email.sent_at))}, {to}
            {email.who && !email.fans.length && ` who said ${sayWho(email.who, surveys.map(asked))}`}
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
                <button type="submit" className="rounded-md border border-destructive/40 px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10">
                  Stop sending
                </button>
              </form>
            )}
            <form action={copyEmail.bind(null, email.id)}>
              <button type="submit" className="rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-foreground/[0.045]">
                Use these words again
              </button>
            </form>
          </div>
        </section>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 rounded-2xl bg-card p-6 ring-1 ring-foreground/[0.08] lg:grid-cols-3">
          {numbers.map(([label, value, note]) => (
            <div key={label}>
              <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-title text-3xl leading-none font-semibold tracking-tight tabular-nums">{n(value)}</dd>
              <dd className="mt-1.5 text-xs text-muted-foreground">{note}</dd>
            </div>
          ))}
        </dl>
      </div>
      <Preview html={mail.html} subject={mail.subject} from={sender?.from_name ?? ""} />
    </div>
  );
}
