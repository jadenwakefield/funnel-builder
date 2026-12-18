import type { ReactNode } from "react";

// Look of the /unlock funnel: Jaden's black and gold (the JW mark), the
// Playfair italic display font from the root layout. Mobile first.

export const btn =
  "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#d4a83a] px-5 py-3.5 text-base font-semibold text-black transition hover:bg-[#e2b94d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a83a] disabled:cursor-not-allowed disabled:opacity-50";

export const input =
  "w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-base text-white placeholder:text-zinc-500 focus:border-[#d4a83a] focus:outline-none focus:ring-2 focus:ring-[#d4a83a]/40";

const STEPS = ["Listen", "Unlock", "Claim", "Bonus", "Done"];

export function Shell({ step, artist, children }: { step: number; artist: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#0a0a0a] text-zinc-100">
      <main className="mx-auto w-full max-w-md px-5 pb-16 pt-8">
        <p className="text-center text-xs font-semibold uppercase tracking-[0.25em] text-[#d4a83a]">{artist}</p>
        <ol className="mt-4 flex justify-center gap-1.5" aria-label={`Step ${step} of ${STEPS.length}`}>
          {STEPS.map((s, i) => (
            <li key={s} className={`h-1 w-8 rounded-full ${i < step ? "bg-[#d4a83a]" : "bg-zinc-800"}`}>
              <span className="sr-only">{`${s}${i + 1 === step ? " (this step)" : ""}`}</span>
            </li>
          ))}
        </ol>
        <div className="mt-8">{children}</div>
      </main>
    </div>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="text-center font-[family-name:var(--font-display)] text-4xl font-medium italic leading-tight text-white">{children}</h1>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-zinc-800 bg-zinc-950 p-5 ${className}`}>{children}</section>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "ok"; children: ReactNode }) {
  const c = tone === "error" ? "border-red-500/40 bg-red-500/10 text-red-200" : tone === "ok" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200" : "border-zinc-700 bg-zinc-900 text-zinc-300";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${c}`}>
      {children}
    </p>
  );
}

export function NotReady() {
  return (
    <div className="grid min-h-dvh place-items-center bg-[#0a0a0a] px-6 text-center text-zinc-300">
      <div>
        <p className="font-[family-name:var(--font-display)] text-3xl italic text-white">Coming soon</p>
        <p className="mt-3 text-sm">This page isn&apos;t ready yet. Check back shortly.</p>
      </div>
    </div>
  );
}

export function StartAgain({ artist, text }: { artist: string; text: string }) {
  return (
    <Shell step={1} artist={artist}>
      <Card className="text-center">
        <p className="text-zinc-300">{text}</p>
        <a href="/unlock" className={`${btn} mt-5`}>
          Start again
        </a>
      </Card>
    </Shell>
  );
}
