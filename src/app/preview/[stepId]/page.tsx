import type { Metadata } from "next";
import { Suspense } from "react";
import { PreviewClient } from "./PreviewClient";

export const metadata: Metadata = { title: "Preview · Funnel Builder", robots: { index: false } };

// The draft lives in the browser (localStorage) until version 1b, so the page
// id is read on the client (useParams), inside Suspense so the shell can prerender.
export default function PreviewPage() {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-sm text-zinc-500">Loading the preview…</div>}>
      <PreviewClient />
    </Suspense>
  );
}
