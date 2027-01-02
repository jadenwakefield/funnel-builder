import { ArrowRight, PanelsTopLeft, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Notice, Page, PageHeader, Status } from "@/components/shell/page";
import { EmptyState, LoadingState } from "@/components/shell/states";
import { Tile } from "@/components/shell/tile";
import { listMyFunnels } from "@/lib/funnels";
import { canSend } from "@/lib/mail/run";
import { dayOf } from "@/lib/mail/sequence";
import { mySender, mySequenceGlances, myStats, type SequenceGlance } from "@/lib/mail/store";
import { EmailTabs } from "../EmailTabs";

export const metadata: Metadata = { title: "Email sequences" };

// The emails that send themselves after someone joins, one line of them for each
// page (2 Jan: they were hard to find at the bottom of Emails).
export default function SequencesPage() {
  return (
    <Page>
      <PageHeader title="Email sequences" description="Emails that send themselves. Someone joins, and these go out to them over the days after." />
      <EmailTabs here="sequences" />
      <Suspense fallback={<LoadingState label="Loading your sequences" />}>
        <Body />
      </Suspense>
    </Page>
  );
}

const n = (v: number) => v.toLocaleString("en-AU");
const SAY = { on: ["On", "ok"], paused: ["Paused", "warn"], off: ["Welcome only", "quiet"] } as const;

async function Body() {
  const [funnels, { sender }, stats] = await Promise.all([listMyFunnels(), mySender(), myStats()]);
  if (!funnels.length) return <EmptyState icon={PanelsTopLeft} title="Make a page first" body="Each page that collects emails can have its own sequence. Once you have a page, it shows here." />;
  const glances = await mySequenceGlances(funnels.map((f) => f.id));
  const sent = stats.get("welcome")?.sent ?? 0;
  return (
    <div className="space-y-5">
      {!canSend() && (
        <Notice role="status" tone="warn">
          Emails aren&apos;t switched on yet, so nothing is sent. You can still get everything ready.
        </Notice>
      )}
      {!sender && (
        <Notice role="status" tone="warn">
          Before any of these can go out,{" "}
          <Link href="/emails" className="font-medium underline underline-offset-4">
            say who your emails are from
          </Link>
          .
        </Notice>
      )}
      {funnels.map((f) => (
        <Line key={f.id} id={f.id} name={f.name} glance={glances.get(f.id) ?? null} />
      ))}
      {sent > 0 && <p className="text-[0.8125rem] text-muted-foreground">{n(sent)} welcome {sent === 1 ? "email" : "emails"} sent so far, from all your pages.</p>}
    </div>
  );
}

function Line({ id, name, glance }: { id: string; name: string; glance: SequenceGlance | null }) {
  const emails = glance?.emails ?? [];
  const days = dayOf(emails);
  const [label, tone] = emails.length && glance?.status === "off" ? (["Not on yet", "warn"] as const) : SAY[glance?.status ?? "off"];
  const href = `/edit/${id}/emails`;
  const inside = glance?.stats?.part_way ?? 0;
  const shown = emails.slice(0, 5);
  return (
    <Tile as="article" lift className="gap-6" data-sequence={glance?.status ?? "off"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold tracking-tight">
            <Link href={href} className="after:absolute after:inset-0 after:rounded-3xl">
              {name}
            </Link>
          </h2>
          <p className="text-[0.8125rem] text-muted-foreground">
            {emails.length ? `${n(emails.length)} ${emails.length === 1 ? "email" : "emails"} over ${days.at(-1) ? `${n(days.at(-1)!)} days` : "one day"}${inside ? `, ${n(inside)} ${inside === 1 ? "fan is" : "fans are"} part way through` : ""}` : "New fans get the welcome email, then nothing else."}
          </p>
        </div>
        <Status tone={tone}>{label}</Status>
      </div>
      <ol className="grid auto-cols-fr grid-flow-col gap-0">
        {emails.length === 0 && <Stop when="Straight away" title="Welcome email" note="With their download, if there is one" last={false} />}
        {shown.map((e, i) => {
          const had = glance?.stats?.steps?.[e.id]?.sent ?? 0;
          return <Stop key={e.id} when={days[i] === 0 ? "Straight away" : `Day ${days[i]}`} title={e.subject || "No subject yet"} note={had ? `${n(had)} sent` : ""} last={i === emails.length - 1 && emails.length >= 5} />;
        })}
        {emails.length > shown.length ? (
          <li className="relative pt-7 text-sm text-muted-foreground">
            <span className="absolute top-0 left-0 flex size-4 items-center justify-center rounded-full bg-foreground/10">
              <ArrowRight className="size-2.5" aria-hidden />
            </span>
            {emails.length - shown.length} more
          </li>
        ) : (
          emails.length < 5 && (
            <li className="relative pt-7 text-sm font-medium text-muted-foreground">
              <span className="absolute top-0 left-0 grid size-4 place-items-center rounded-full border border-dashed border-foreground/40">
                <Plus className="size-2.5" aria-hidden />
              </span>
              {emails.length ? "Add another" : "Add the next one"}
            </li>
          )
        )}
      </ol>
    </Tile>
  );
}

function Stop({ when, title, note, last }: { when: string; title: string; note: string; last: boolean }) {
  return (
    <li className="relative min-w-0 pt-7 pr-5">
      {!last && <span aria-hidden className="absolute top-[0.4375rem] right-1 left-5 border-t border-foreground/15" />}
      <span aria-hidden className="absolute top-0 left-0 grid size-4 place-items-center rounded-full bg-foreground/15">
        <span className="size-1.5 rounded-full bg-foreground" />
      </span>
      <p className="text-xs text-muted-foreground">{when}</p>
      <p className="mt-0.5 line-clamp-2 text-sm leading-5 font-medium">{title}</p>
      {note && <p className="mt-0.5 truncate text-xs text-muted-foreground">{note}</p>}
    </li>
  );
}
