import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Page, PageHeader, Panel, Section, Status } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import { mySurveys } from "@/lib/surveys/store";
import { whatsWrong } from "@/lib/surveys/survey";
import { newSurvey } from "./actions";

export const metadata: Metadata = { title: "Surveys" };

export default function SurveysPage() {
  return (
    <Page>
      <PageHeader title="Surveys" description="Ask your fans a few questions, or take applications for something only you can make." />
      <Suspense fallback={<LoadingState label="Loading your surveys" rows={2} />}>
        <List />
      </Suspense>
      <Section id="ask" title="Get to know your fans" description="They don't type their name or email, and you see who said what.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Start kind="ready" title="Six questions, ready to send" body="What they listen to, whether they make music, live shows, their city and their birthday. Change anything." />
          <Start kind="blank" title="Start from scratch" body="Write your own questions." />
        </div>
      </Section>
      <Section id="apply" title="Take applications" description="Fans see your starting price first, then answer five questions. You say yes or no to each one, and we email them your answer.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Start kind="song" title="A custom song" body="Who it's for, what it should say, and when they need it." />
          <Start kind="show" title="A private show" body="The occasion, the place, the date and how many people." />
        </div>
      </Section>
    </Page>
  );
}

function Start({ kind, title, body }: { kind: Parameters<typeof newSurvey>[0]; title: string; body: string }) {
  return (
    <form action={newSurvey.bind(null, kind)}>
      <button type="submit" className="size-full rounded-2xl bg-card p-5 text-left ring-1 ring-foreground/[0.08] transition-shadow hover:ring-foreground/30">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-1 block text-[0.8125rem] leading-5 text-pretty text-muted-foreground">{body}</span>
      </button>
    </form>
  );
}

async function List() {
  const surveys = await mySurveys();
  if (!surveys.length) return null;
  return (
    <Panel>
      <ul className="divide-y">
        {surveys.map((s) => {
          const [label, tone] = s.closed ? (["Closed", "quiet"] as const) : whatsWrong(s) ? (["Not finished", "warn"] as const) : (["Open", "ok"] as const);
          return (
            <li key={s.id} className="flex items-center gap-5 py-3.5">
              <Link href={`/surveys/${s.id}`} className="min-w-0 flex-1 truncate text-sm font-medium decoration-foreground/30 underline-offset-4 hover:underline">
                {s.title.trim() || "No name yet"}
              </Link>
              <Link href={`/surveys/${s.id}/answers`} className="shrink-0 text-[0.8125rem] text-muted-foreground tabular-nums underline decoration-foreground/30 underline-offset-4 hover:text-foreground">
                {s.answers.toLocaleString("en-AU")} {s.purpose === "application" ? (s.answers === 1 ? "application" : "applications") : s.answers === 1 ? "answer" : "answers"}
              </Link>
              <Status tone={tone}>{label}</Status>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
