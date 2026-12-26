import type { Metadata } from "next";

export const metadata: Metadata = { title: "Nearly done · Funnel Builder" };

// Shown after the first of the two links that change a sign-in email.
export default function NearlyPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-zinc-100 px-4 font-sans text-zinc-900">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Nearly done</h1>
        <p className="mt-2 text-sm text-zinc-600">
          That&apos;s one of the two links. Now open your other inbox and press the link there. Until then, you still sign in with your old email.
        </p>
      </div>
    </main>
  );
}
