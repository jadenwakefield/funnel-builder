import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Editor } from "@/editor/Editor";
import { loadDraft, myRoot } from "@/lib/funnels";

export const metadata: Metadata = { title: "Editor · Funnel Builder", robots: { index: false } };

const Loading = () => <div className="grid h-dvh place-items-center font-sans text-sm text-zinc-500">Loading the editor…</div>;

export default function EditPage({ params }: PageProps<"/edit/[funnelId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <EditorLoader params={params} />
    </Suspense>
  );
}

async function EditorLoader({ params }: { params: PageProps<"/edit/[funnelId]">["params"] }) {
  const { funnelId } = await params;
  const [draft, root] = await Promise.all([loadDraft(funnelId), myRoot()]);
  if (!draft || draft.funnel.steps.length === 0) notFound();
  return <Editor initial={draft.funnel} publishedAt={draft.publishedAt} live={draft.live} root={root} />;
}
