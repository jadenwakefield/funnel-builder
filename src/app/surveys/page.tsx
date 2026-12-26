import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { mySurveys } from "@/lib/surveys/store";
import { whatsWrong } from "@/lib/surveys/survey";
import { newSurvey } from "./actions";

export const metadata: Metadata = { title: "Surveys · Funnel Builder" };

export default function SurveysPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Surveys</h1>
      </header>
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <section className="rounded-lg border border-zinc-200 bg-white p-4">
          <h2 className="text-lg font-semibold">Get to know your fans</h2>
          <p className="mt-1 max-w-prose text-sm text-zinc-600">
            Ask a few questions and email them to your fans. They don&apos;t type their name or email, and you see who said what.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <form action={newSurvey.bind(null, "ready")}>
              <button type="submit" className="size-full rounded-lg border-2 border-blue-600 p-4 text-left hover:bg-blue-50">
                <span className="block font-semibold">Start with six questions</span>
                <span className="mt-1 block text-sm text-zinc-600">What they listen to, whether they make music, live shows, their city and their birthday. Change anything.</span>
              </button>
            </form>
            <form action={newSurvey.bind(null, "blank")}>
              <button type="submit" className="size-full rounded-lg border border-zinc-300 p-4 text-left hover:bg-zinc-50">
                <span className="block font-semibold">Start from scratch</span>
                <span className="mt-1 block text-sm text-zinc-600">Write your own questions.</span>
              </button>
            </form>
          </div>
        </section>
        <section className="rounded-lg border border-zinc-200 bg-white p-4">
          <h2 className="text-lg font-semibold">Take applications</h2>
          <p className="mt-1 max-w-prose text-sm text-zinc-600">
            For something only you can make. Fans see your starting price first, then answer five questions. You read each one and say yes or no, and we email them your answer.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <form action={newSurvey.bind(null, "song")}>
              <button type="submit" className="size-full rounded-lg border border-zinc-300 p-4 text-left hover:bg-zinc-50">
                <span className="block font-semibold">A custom song</span>
                <span className="mt-1 block text-sm text-zinc-600">Who it&apos;s for, what it should say, and when they need it.</span>
              </button>
            </form>
            <form action={newSurvey.bind(null, "show")}>
              <button type="submit" className="size-full rounded-lg border border-zinc-300 p-4 text-left hover:bg-zinc-50">
                <span className="block font-semibold">A private show</span>
                <span className="mt-1 block text-sm text-zinc-600">The occasion, the place, the date and how many people.</span>
              </button>
            </form>
          </div>
        </section>
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your surveys…</p>}>
          <List />
        </Suspense>
      </div>
    </main>
  );
}

async function List() {
  const surveys = await mySurveys();
  if (!surveys.length) return null;
  return (
    <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white">
      {surveys.map((s) => {
        const [label, colour] = s.closed ? ["Closed", "bg-zinc-100 text-zinc-600"] : whatsWrong(s) ? ["Not finished", "bg-amber-100 text-amber-950"] : ["Open", "bg-green-100 text-green-900"];
        return (
          <li key={s.id} className="flex items-center gap-3 px-4 hover:bg-zinc-50">
            <Link href={`/surveys/${s.id}`} className="min-w-0 flex-1 truncate py-3 font-medium">
              {s.title.trim() || "No name yet"}
            </Link>
            <Link href={`/surveys/${s.id}/answers`} className="shrink-0 py-3 text-sm text-blue-700 tabular-nums hover:underline">
              {s.answers.toLocaleString("en-AU")} {s.purpose === "application" ? (s.answers === 1 ? "application" : "applications") : s.answers === 1 ? "answer" : "answers"}
            </Link>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${colour}`}>{label}</span>
          </li>
        );
      })}
    </ul>
  );
}
