import { Page, PageHeader } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Bar } from "@/app/(app)/analytics/Detail";
import { topCities } from "@/lib/cities";
import { mySender } from "@/lib/mail/store";
import { mySurvey, surveyAnswers } from "@/lib/surveys/store";
import { tally, type Tally } from "@/lib/surveys/survey";
import { FanAnswerList } from "./FanAnswerList";

export const metadata: Metadata = { title: "Survey answers" };

export default function AnswersPage({ params }: PageProps<"/surveys/[id]/answers">) {
  return (
    <Page>
      <Suspense fallback={<LoadingState label="Loading the answers" />}>
        <Body params={params} />
      </Suspense>
    </Page>
  );
}

const n = (v: number) => v.toLocaleString("en-AU");
const people = (v: number) => `${n(v)} ${v === 1 ? "fan" : "fans"}`;
const SHOWN = 100; // written answers drawn at once

async function Body({ params }: { params: PageProps<"/surveys/[id]/answers">["params"] }) {
  const { id } = await params;
  const [survey, rows, { sender }] = await Promise.all([mySurvey(id), surveyAnswers(id), mySender()]);
  if (!survey) notFound();
  const applying = survey.purpose === "application";
  const waiting = rows.filter((r) => !r.decision).length;
  const totals = tally(survey.questions, rows.map((r) => ({ fan: r.name?.trim() || r.email, answers: r.answers })));
  return (
    <>
      <PageHeader title={survey.title.trim() || "Survey"} back={{ href: `/surveys/${id}`, label: applying ? "Application" : "Survey" }}
        actions={
          <>
            {rows.length > 0 && (
          <a href={`/api/surveys/${id}`} className="rounded-md bg-foreground px-3 py-1.5 text-sm font-semibold text-background hover:bg-foreground/90">
            Download as a spreadsheet
          </a>
        )}
          </>
        }
      />
      <div className="max-w-4xl space-y-6">
        {rows.length === 0 ? (
          <p className="rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-4 text-sm text-muted-foreground">{applying ? "No applications yet. We email you each time somebody applies." : "No answers yet. They show up here as soon as a fan sends theirs."}</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              <strong className="text-foreground">{people(rows.length)}</strong> {applying ? "applied" : "answered"}.{applying && waiting > 0 && ` ${n(waiting)} waiting for your answer.`}
            </p>
            {!applying && totals.map((t) => <Question key={t.id} t={t} />)}
            <FanAnswerList fans={rows} applying={applying ? { title: survey.title.trim(), artist: sender?.from_name ?? "" } : null} />
          </>
        )}
      </div>
    </>
  );
}

function Question({ t }: { t: Tally }) {
  const bars =
    t.kind === "city"
      ? topCities(t.words.map((w) => ({ city: w.said, unsubscribedAt: null }))).map((c) => ({ option: c.name, fans: c.fans, gone: false }))
      : t.counts;
  return (
    <section className="rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-4">
      <h2 className="font-semibold break-words">{t.text}</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {people(t.answered)} answered{t.kind === "many" && ". They could pick more than one"}
        {t.kind === null && ". You've since taken this question out"}
      </p>
      {bars.length > 0 && t.answered > 0 && (
        <ul className="mt-3 space-y-3">
          {bars.map((c) => (
            <li key={c.option} className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 text-sm sm:grid-cols-[12rem_1fr_6rem] sm:items-center">
              <span className="min-w-0 break-words">
                {c.option}
                {c.gone && <span className="text-muted-foreground"> (an old answer)</span>}
              </span>
              <Bar share={c.fans / t.answered} className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto" />
              <span className="text-right tabular-nums">
                {n(c.fans)} <span className="ml-1.5 text-muted-foreground">{Math.round((c.fans / t.answered) * 100)}%</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {bars.length === 0 && t.words.length > 0 && (
        <>
          <ul className="mt-3 max-h-96 divide-y overflow-y-auto text-sm">
            {t.words.slice(0, SHOWN).map((w, i) => (
              <li key={i} className="py-2">
                <span className="block break-words whitespace-pre-line">{w.said}</span>
                <span className="block text-xs break-words text-muted-foreground">{w.fan}</span>
              </li>
            ))}
          </ul>
          {t.words.length > SHOWN && <p className="mt-2 text-xs text-muted-foreground">The newest {SHOWN}. All of them are in the spreadsheet.</p>}
        </>
      )}
    </section>
  );
}
