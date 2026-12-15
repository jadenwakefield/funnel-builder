import { SITE_URL } from "@/lib/site";

// A funnel address that isn't live (mistyped, unpublished or renamed). Online,
// every address the artist's site doesn't have lands here too, so it points
// back to the artist's homepage.
export default function FunnelNotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-zinc-950 px-6 text-center font-sans text-zinc-100">
      <div className="max-w-sm space-y-4">
        <h1 className="text-2xl font-semibold">This page isn&apos;t here</h1>
        <p className="text-sm leading-relaxed text-zinc-400">The link may be mistyped, or the page has moved.</p>
        <a href={SITE_URL || "/"} className="inline-block rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-zinc-950">
          Go to the homepage
        </a>
      </div>
    </main>
  );
}
