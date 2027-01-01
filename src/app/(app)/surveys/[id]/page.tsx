import { Page } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DEFAULT_THEME } from "@/editor/theme";
import { mySender } from "@/lib/mail/store";
import { mySurvey } from "@/lib/surveys/store";
import { SurveyEditor } from "./SurveyEditor";

export const metadata: Metadata = { title: "Survey" };

export default function SurveyPage({ params }: PageProps<"/surveys/[id]">) {
  return (
    <Page>
      <Suspense fallback={<LoadingState label="Loading your survey" />}>
        <Body params={params} />
      </Suspense>
    </Page>
  );
}

async function Body({ params }: { params: PageProps<"/surveys/[id]">["params"] }) {
  const { id } = await params;
  const [survey, { sender }] = await Promise.all([mySurvey(id), mySender()]);
  if (!survey) notFound();
  return <SurveyEditor row={survey} artist={sender?.from_name ?? ""} theme={DEFAULT_THEME} />;
}
