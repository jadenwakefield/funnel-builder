import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense, type ReactNode } from "react";
import { DEFAULT_THEME } from "@/editor/theme";
import type { Theme } from "@/lib/types";
import { openSurvey } from "@/lib/surveys/answer";
import { cleanQuestions, ready } from "@/lib/surveys/survey";
import { themeVars } from "@/runtime/theme";
import { answerSurvey } from "./actions";
import { SurveyForm } from "./SurveyForm";

// What a fan sees when they press the button in a survey email:
// /s/{survey}?m={that email's id}. The id says who they are, so they never type
// their name or address. Opening the page saves nothing. ?test=1 shows the
// survey without saving, for the artist.

export const metadata: Metadata = { title: "A few questions", robots: { index: false } };

export default function SurveyPage({ params, searchParams }: PageProps<"/s/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0b0b0c]" />}>
      <Open params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Open({ params, searchParams }: Pick<PageProps<"/s/[id]">, "params" | "searchParams">) {
  await io();
  const [{ id }, { m, test }] = await Promise.all([params, searchParams]);
  const { survey: s, failed } = await openSurvey(id, m);
  const theme = { ...DEFAULT_THEME, ...s?.theme };
  const say = (title: string, words: string) => (
    <Look theme={theme}>
      <h1 className="text-center text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-center text-[var(--fb-muted)]">{words}</p>
    </Look>
  );
  if (failed) return say("That didn't load", "Try the button in the email again in a minute.");
  if (!s) return say("This link isn't right", "Go back to the email and press the button again.");

  const questions = ready(cleanQuestions(s.questions));
  if (s.closed || !questions.length) return say(s.purpose === "application" ? "This isn't open right now" : "This survey has finished", "Thanks for coming to have a look.");
  const testing = test === "1" && !s.fan;
  if (!s.fan && !testing) return say("Open this from your email", "Press the button in the email you got. That's how your answers get to the right place.");

  return (
    <Look theme={theme}>
      <SurveyForm
        survey={{ title: s.title, intro: s.intro, questions, thanks: s.thanks, link_label: s.link_label, link_url: s.link_url, purpose: s.purpose, price: s.price }}
        artist={s.artist ?? ""}
        already={s.answered}
        decided={s.decided}
        note={testing ? "This is a test. Nothing is saved." : undefined}
        send={testing ? null : answerSurvey.bind(null, id, m as string)}
      />
    </Look>
  );
}

function Look({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <main style={{ ...themeVars(theme), fontFamily: "var(--fb-body-font)" }} className="flex min-h-dvh flex-col bg-[var(--fb-bg)] px-5 py-10 sm:justify-center text-[var(--fb-text)]">
      <div className="mx-auto w-full max-w-md">{children}</div>
    </main>
  );
}
