import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DEFAULT_THEME } from "@/editor/theme";
import { mySender } from "@/lib/mail/store";
import { mySurvey } from "@/lib/surveys/store";
import { SurveyEditor } from "./SurveyEditor";

export const metadata: Metadata = { title: "Survey · Funnel Builder" };

export default function SurveyPage({ params }: PageProps<"/surveys/[id]">) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <Suspense fallback={<p className="p-4 text-sm text-zinc-500">Loading your survey…</p>}>
        <Body params={params} />
      </Suspense>
    </main>
  );
}

async function Body({ params }: { params: PageProps<"/surveys/[id]">["params"] }) {
  const { id } = await params;
  const [survey, { sender }] = await Promise.all([mySurvey(id), mySender()]);
  if (!survey) notFound();
  return <SurveyEditor row={survey} artist={sender?.from_name ?? ""} theme={DEFAULT_THEME} />;
}
