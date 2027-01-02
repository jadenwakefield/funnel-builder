import { ArrowRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Page, PageHeader, Section, Status } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import { Tile } from "@/components/shell/tile";
import { Button } from "@/components/ui/button";
import { mySurveys } from "@/lib/surveys/store";
import { whatsWrong } from "@/lib/surveys/survey";
import { newSurvey } from "./actions";

export const metadata: Metadata = { title: "Surveys" };

export default function SurveysPage() {
  return (
    <Page>
      <PageHeader
        title="Surveys"
        description="Ask your fans a few questions, or take applications for something only you can make."
        actions={
          <form action={newSurvey.bind(null, "blank")}>
            <Button type="submit" variant="secondary">
              <Plus aria-hidden /> Write your own
            </Button>
          </form>
        }
      />
      <Suspense fallback={<LoadingState label="Loading your surveys" rows={2} />}>
        <List />
      </Suspense>
      <Section id="start" title="Start with one that's ready" description="Fans never type their name or email, and you see who said what. Change anything you like.">
        <div className="grid gap-5 lg:grid-cols-3">
          <Start
            kind="ready"
            title="Get to know your fans"
            body="What they listen to, live shows, their city and their birthday."
            note="6 questions, about a minute"
            ask="Are you a music lover, or do you make music too?"
            answers={["I love listening", "I make music", "Both"]}
          />
          <Start
            kind="song"
            title="A custom song"
            body="They see your starting price first. You say yes or no, and we email them your answer."
            note="An application"
            ask="Who is the song for?"
            answers={["My partner", "Mum and Dad", "A friend"]}
          />
          <Start
            kind="show"
            title="A private show"
            body="The occasion, the place, the date and how many people. You say yes or no to each one."
            note="An application"
            ask="What's the occasion?"
            answers={["A birthday", "A wedding", "Just because"]}
          />
        </div>
      </Section>
    </Page>
  );
}

// What a fan would see, peeking out of the top of the tile.
function Start({ kind, title, body, note, ask, answers }: { kind: Parameters<typeof newSurvey>[0]; title: string; body: string; note: string; ask: string; answers: string[] }) {
  return (
    <form action={newSurvey.bind(null, kind)} className="flex">
      <button type="submit" className="tile tile-lift group relative flex w-full flex-col overflow-hidden text-left">
        <span aria-hidden className="relative block h-52 w-full overflow-hidden bg-foreground/[0.03]">
          <span className="absolute inset-x-8 top-8 block rounded-2xl bg-background p-5 shadow-[0_24px_48px_-20px_rgb(0_0_0/0.6)] ring-1 ring-foreground/10 transition-transform duration-300 ease-out group-hover:-translate-y-1.5">
            <span className="block font-title text-[1.0625rem] leading-snug font-semibold tracking-tight text-balance">{ask}</span>
            <span className="mt-4 block space-y-2">
              {answers.map((a, i) => (
                <span key={a} className={`block rounded-xl px-3.5 py-2 text-[0.8125rem] ring-1 ${i === 0 ? "bg-foreground font-medium text-background ring-transparent" : "ring-foreground/12"}`}>
                  {a}
                </span>
              ))}
            </span>
          </span>
          <span className="absolute inset-x-0 bottom-0 block h-16 bg-linear-to-t from-card to-transparent" />
        </span>
        <span className="flex flex-1 flex-col p-6 pt-4">
          <span className="block font-title text-xl leading-tight font-semibold tracking-tight">{title}</span>
          <span className="mt-1.5 block text-sm leading-5 text-pretty text-muted-foreground">{body}</span>
          <span className="mt-auto flex items-center justify-between gap-3 pt-5 text-[0.8125rem] text-muted-foreground">
            {note}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
          </span>
        </span>
      </button>
    </form>
  );
}

async function List() {
  const surveys = await mySurveys();
  if (!surveys.length) return null;
  return (
    <Section id="yours" title="Your surveys">
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {surveys.map((s) => {
          const [label, tone] = s.closed ? (["Closed", "quiet"] as const) : whatsWrong(s) ? (["Not finished", "warn"] as const) : (["Open", "ok"] as const);
          const applying = s.purpose === "application";
          return (
            <Tile as="li" lift key={s.id} className="min-h-52 justify-between gap-6">
              <div className="flex items-start justify-between gap-4">
                <h3 className="line-clamp-2 leading-snug font-medium">
                  <Link href={`/surveys/${s.id}`} className="after:absolute after:inset-0 after:rounded-3xl">
                    {s.title.trim() || "No name yet"}
                  </Link>
                </h3>
                <Status tone={tone}>{label}</Status>
              </div>
              <div className="flex items-end justify-between gap-4">
                <p>
                  <span className="block font-title text-[2.75rem] leading-none font-semibold tracking-tight tabular-nums">{s.answers.toLocaleString("en-AU")}</span>
                  <span className="mt-1.5 block text-[0.8125rem] text-muted-foreground">{applying ? (s.answers === 1 ? "application" : "applications") : s.answers === 1 ? "answer" : "answers"}</span>
                </p>
                {s.answers > 0 ? (
                  <Link href={`/surveys/${s.id}/answers`} className="relative flex items-center gap-1.5 rounded-md text-sm font-medium underline-offset-4 hover:underline">
                    {applying ? "See who applied" : "See what they said"} <ArrowRight className="size-4" aria-hidden />
                  </Link>
                ) : (
                  <span className="text-[0.8125rem] text-muted-foreground">
                    {s.questions.length} {s.questions.length === 1 ? "question" : "questions"}
                  </span>
                )}
              </div>
            </Tile>
          );
        })}
      </ul>
    </Section>
  );
}
