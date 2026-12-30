import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Editor } from "@/editor/Editor";
import { loadDraft, myRoot } from "@/lib/funnels";
import { mySequence } from "@/lib/mail/store";

export const metadata: Metadata = { title: "Editor", robots: { index: false } };

const Loading = () => <div data-app className="grid h-dvh place-items-center font-sans text-sm text-muted-foreground">Loading the editor…</div>;

export default function EditPage({ params }: PageProps<"/edit/[funnelId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <EditorLoader params={params} />
    </Suspense>
  );
}

async function EditorLoader({ params }: { params: PageProps<"/edit/[funnelId]">["params"] }) {
  const { funnelId } = await params;
  const [draft, root, sequence] = await Promise.all([
    loadDraft(funnelId),
    myRoot(),
    mySequence(funnelId).catch(() => null), // only shown beside the pages, so never in the way of editing them
  ]);
  if (!draft || draft.funnel.steps.length === 0) notFound();
  return <Editor initial={draft.funnel} publishedAt={draft.publishedAt} live={draft.live} root={root} emails={sequence?.draft.map(({ id, subject, wait }) => ({ id, subject, wait })) ?? null} />;
}
