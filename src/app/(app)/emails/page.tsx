import { Mail, PenLine } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Notice, Page, PageHeader, Panel, RowLink, Section, Status } from "@/components/shell/page";
import { EmptyState, LoadingState } from "@/components/shell/states";
import { Button } from "@/components/ui/button";
import { lastUsed, listMyFunnels } from "@/lib/funnels";
import { canSend, inboxDomain } from "@/lib/mail/run";
import { myEmails, myNotes, mySender, mySequences, myStats } from "@/lib/mail/store";
import { newEmail } from "./actions";
import { Notes } from "./Notes";
import { SenderForm } from "./SenderForm";

export const metadata: Metadata = { title: "Emails" };

export default function EmailsPage() {
  return (
    <Page>
      <PageHeader
        title="Emails"
        description="Write to your fans, and look after what new ones get when they join."
        actions={
          <Suspense>
            <Write />
          </Suspense>
        }
      />
      <Suspense fallback={<LoadingState label="Loading your emails" />}>
        <Body />
      </Suspense>
    </Page>
  );
}

// Not until we know who they're from: that's the first job.
async function Write() {
  const { sender } = await mySender();
  if (!sender) return null;
  return (
    <form action={newEmail}>
      <Button type="submit" className="font-semibold">
        <PenLine aria-hidden /> Write an email
      </Button>
    </form>
  );
}

const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });
const EMAIL = { draft: ["Draft", "quiet"], sending: ["Sending", "warn"], sent: ["Sent", "ok"], stopped: ["Stopped", "quiet"] } as const;
const SEQUENCE = { on: ["On", "ok"], paused: ["Paused", "warn"], off: ["Welcome only", "quiet"] } as const;

async function Body() {
  const [{ sender, loginEmail }, stats, last, emails, notes, funnels, sequences] = await Promise.all([mySender(), myStats(), lastUsed(), myEmails(), myNotes(), listMyFunnels(), mySequences()]);
  const welcome = stats.get("welcome");
  const n = (v: number) => v.toLocaleString("en-AU");
  return (
    <>
      {!canSend() && (
        <Notice role="status" tone="warn">
          Emails aren&apos;t switched on for this builder yet, so nothing is sent. You can still get everything ready.
        </Notice>
      )}
      {sender?.paused_at && (
        <Notice role="alert" tone="bad">
          <strong>Your emails are paused.</strong> {sender.pause_reason ? `Why: ${sender.pause_reason}. ` : ""}Your fans and funnels are safe. We&apos;ll be in touch to sort it out.
        </Notice>
      )}
      <Notes notes={notes} link />
      <SenderForm sender={sender} suggestedName={last.artist} loginEmail={loginEmail} inboxDomain={inboxDomain()} />
      {sender && (
        <Section id="sent" title="Emails you've written" description="Send one to everyone, to the fans in one city, or by what they told you.">
          {emails.length === 0 ? (
            <EmptyState icon={Mail} title="Nothing written yet" body="A few lines about a new song or a show is plenty." />
          ) : (
            <Panel>
              <ul>
                {emails.map((e) => {
                  const [label, tone] = EMAIL[e.status];
                  return (
                    <RowLink
                      key={e.id}
                      href={`/emails/${e.id}`}
                      title={e.subject || "No subject yet"}
                      description={e.status === "draft" ? `Last changed ${day.format(new Date(e.updated_at))}` : `${day.format(new Date(e.sent_at ?? e.updated_at))}, ${n(stats.get(e.id)?.sent ?? 0)} of ${n(e.total)} sent`}
                      note={<Status tone={tone}>{label}</Status>}
                    />
                  );
                })}
              </ul>
            </Panel>
          )}
        </Section>
      )}
      <Section
        id="after"
        title="After they join"
        description={
          <>
            Every fan gets a welcome email straight away, with their download if there is one. Each funnel can send more over the days after.
            {sender && ` ${n(welcome?.sent ?? 0)} welcome ${welcome?.sent === 1 ? "email" : "emails"} sent so far${welcome && welcome.bounced > 0 ? `, and ${n(welcome.bounced)} went to addresses that don't exist` : ""}.`}
          </>
        }
      >
        {funnels.length > 0 && (
          <Panel>
            <ul>
              {funnels.map((f) => {
                const [label, tone] = SEQUENCE[sequences.get(f.id) ?? "off"];
                return <RowLink key={f.id} href={`/edit/${f.id}/emails`} title={f.name} note={<Status tone={tone}>{label}</Status>} />;
              })}
            </ul>
          </Panel>
        )}
      </Section>
    </>
  );
}
