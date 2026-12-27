// An address with nothing live at it (mistyped, unpublished or renamed).
export function FanNotFound({ home }: { home?: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-zinc-950 px-6 text-center font-sans text-zinc-100">
      <div className="max-w-sm space-y-4">
        <h1 className="text-2xl font-semibold">This page isn&apos;t here</h1>
        <p className="text-sm leading-relaxed text-zinc-400">The link may be mistyped, or the page has moved.</p>
        {home && (
          <a href={home} className="inline-block rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-zinc-950">
            Go to the homepage
          </a>
        )}
      </div>
    </main>
  );
}
