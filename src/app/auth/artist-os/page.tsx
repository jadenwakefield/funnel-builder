"use client";

import { useEffect, useState } from "react";
import type { EnterResult, StopReason } from "@/lib/artist-os/enter";

// Artist OS sends the artist here with a signed pass after the # in the
// address (docs/ARTIST-OS-SIGN-IN.md). Browsers never send that part to a
// server. Take it out of the address, post it, then open Your funnels.
let started = false; // once per page load (React runs effects twice while testing)

const AGAIN = "Go back to Artist OS and click Funnels again.";
const MESSAGES: Record<StopReason, string> = {
  off: "Signing in from Artist OS isn't switched on yet.",
  bad: `This sign-in link didn't work. ${AGAIN}`,
  expired: `This sign-in link is too old. ${AGAIN}`,
  used: `This sign-in link was already used. ${AGAIN}`,
  unconfirmed: "Your email isn't confirmed in Artist OS yet. Confirm it there, then click Funnels again.",
  clash:
    "Your Artist OS email is already used by a different Funnel Builder account. We haven't changed or joined anything. Ask for help to sort out which account is yours.",
  plan: "Funnels isn't part of your plan yet.",
  error: `Something went wrong on our side. ${AGAIN}`,
};

type View = { name: "working" } | { name: "stop"; reason: StopReason } | { name: "switch"; pass: string; current: string; next: string };

async function send(pass: string, switchOk: boolean): Promise<EnterResult> {
  try {
    const r = await fetch("/auth/artist-os/enter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pass, switch: switchOk }),
    });
    return (await r.json()) as EnterResult;
  } catch {
    return { status: "stop", reason: "error" };
  }
}

export default function FromArtistOs() {
  const [view, setView] = useState<View>({ name: "working" });

  function show(pass: string, result: EnterResult) {
    if (result.status === "ok") window.location.replace("/"); // always here, never an address from the pass
    else if (result.status === "switch") setView({ name: "switch", pass, current: result.current, next: result.next });
    else setView({ name: "stop", reason: result.reason });
  }

  useEffect(() => {
    if (started) return;
    started = true;
    const pass = new URLSearchParams(window.location.hash.slice(1)).get("pass") ?? "";
    history.replaceState(null, "", window.location.pathname);
    void send(pass, false).then((result) => show(pass, result)); // with no pass, the server answers "didn't work"
  }, []);

  if (view.name === "working") {
    return (
      <main className="grid min-h-dvh place-items-center bg-zinc-100 px-4 font-sans text-sm text-zinc-600">
        <p role="status">Signing you in…</p>
      </main>
    );
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-zinc-100 px-4 font-sans text-zinc-900">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-sm">
        {view.name === "switch" ? (
          <>
            <h1 className="text-xl font-semibold">Switch accounts?</h1>
            <p className="mt-2 text-sm break-words text-zinc-700">
              You&apos;re signed in as <strong>{view.current}</strong>. Artist OS wants to sign you in as <strong>{view.next}</strong>.
            </p>
            <button
              type="button"
              onClick={() => {
                setView({ name: "working" });
                void send(view.pass, true).then((result) => show(view.pass, result));
              }}
              className="mt-5 w-full rounded-md bg-blue-600 px-3 py-2.5 text-sm font-semibold break-words text-white"
            >
              Switch to {view.next}
            </button>
            {/* A full page load on purpose: it clears the pass from memory. */}
            <button
              type="button"
              onClick={() => window.location.replace("/")}
              className="mt-2 w-full rounded-md border border-zinc-300 px-3 py-2.5 text-sm font-semibold break-words text-zinc-800 hover:bg-zinc-50"
            >
              Stay as {view.current}
            </button>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Couldn&apos;t sign you in</h1>
            <p className="mt-2 text-sm text-zinc-700" role="alert">
              {MESSAGES[view.reason]}
            </p>
            {/* A plain link: a full page load. */}
            <a href="/login" className="mt-5 inline-block text-sm font-medium text-blue-700 hover:underline">
              Sign in with your email instead
            </a>
          </>
        )}
      </div>
    </main>
  );
}
