import type { Metadata } from "next";
import Link from "next/link";
import { Upload } from "./Upload";

export const metadata: Metadata = { title: "Upload a list · Funnel Builder" };

export default function UploadPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/fans" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Your fans
        </Link>
        <h1 className="flex-1 text-base font-semibold">Upload a list</h1>
      </header>
      <div className="mx-auto max-w-2xl p-4">
        <Upload />
      </div>
    </main>
  );
}
