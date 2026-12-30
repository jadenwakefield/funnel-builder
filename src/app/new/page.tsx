import type { Metadata } from "next";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { canWrite, myAbout } from "@/lib/ai/write";
import { lastUsed } from "@/lib/funnels";
import { mySender } from "@/lib/mail/store";
import { StarterGallery } from "./StarterGallery";

export const metadata: Metadata = { title: "New funnel · Funnel Builder", robots: { index: false } };

export default function NewFunnelPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-1 border-b border-zinc-200 bg-white px-2 py-3">
        <Link href="/" aria-label="Back to your funnels" className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100">
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="text-base font-semibold">New funnel</h1>
      </header>
      <Suspense fallback={<p className="p-6 text-sm text-zinc-500">Loading…</p>}>
        <Gallery />
      </Suspense>
    </main>
  );
}

async function Gallery() {
  const [last, about, { sender }] = await Promise.all([lastUsed(), myAbout(), mySender()]);
  if (!sender) redirect("/setup");
  return <StarterGallery lastArtist={last.artist || sender.from_name} lastLook={last.look} about={canWrite() ? about : null} />;
}
