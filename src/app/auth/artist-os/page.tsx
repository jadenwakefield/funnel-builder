"use client";

import { useEffect, useState } from "react";
import { Door } from "@/components/shell/door";
import { Button } from "@/components/ui/button";
import { THEME_KEY } from "@/components/shell/theme-script";
import type { EnterResult, StopReason } from "@/lib/artist-os/enter";
import { placeFor } from "@/lib/artist-os/places";

// Artist OS sends the artist here with a signed pass after the # in the
// address (docs/ARTIST-OS-SIGN-IN.md). Browsers never send that part to a
// server. Take it out of the address, post it, then open Your funnels.
let started = false; // once per page load (React runs effects twice while testing)

let place = "/"; // always one of ours (places.ts), never an address from the link

const AGAIN = "Go back to The Front Row and click Funnels again.";
const MESSAGES: Record<StopReason, string> = {
  off: "Signing in from The Front Row isn't switched on yet.",
  bad: `This sign-in link didn't work. ${AGAIN}`,
  expired: `This sign-in link is too old. ${AGAIN}`,
  used: `This sign-in link was already used. ${AGAIN}`,
  unconfirmed: "Your email isn't confirmed in The Front Row yet. Confirm it there, then click Funnels again.",
  clash:
    "Your Front Row email is already used by a different Funnels account. We haven't changed or joined anything. Ask for help to sort out which account is yours.",
  plan: "Funnels isn't part of your plan yet.",
  error: `Something went wrong on our side. ${AGAIN}`,
};

type View = { name: "working" } | { name: "stop"; reason: StopReason } | { name: "switch"; pass: string; current: string; next: string };

// light: their light or dark choice, which is made in Artist OS.
type Answer = EnterResult & { light?: boolean };

async function send(pass: string, switchOk: boolean): Promise<Answer> {
  try {
    const r = await fetch("/auth/artist-os/enter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pass, switch: switchOk }),
    });
    return (await r.json()) as Answer;
  } catch {
    return { status: "stop", reason: "error" };
  }
}

export default function FromArtistOs() {
  const [view, setView] = useState<View>({ name: "working" });

  function show(pass: string, result: Answer) {
    if (result.status === "ok") {
      try {
        if (typeof result.light === "boolean") localStorage.setItem(THEME_KEY, result.light ? "light" : "dark");
      } catch {
        // Storage is blocked: it opens dark.
      }
      window.location.replace(place);
    } else if (result.status === "switch") setView({ name: "switch", pass, current: result.current, next: result.next });
    else setView({ name: "stop", reason: result.reason });
  }

  useEffect(() => {
    if (started) return;
    started = true;
    const sent = new URLSearchParams(window.location.hash.slice(1));
    const pass = sent.get("pass") ?? "";
    place = placeFor(sent.get("to") ?? "");
    history.replaceState(null, "", window.location.pathname);
    void send(pass, false).then((result) => show(pass, result)); // with no pass, the server answers "didn't work"
  }, []);

  if (view.name === "working") {
    return (
      <main data-app className="grid min-h-dvh place-items-center bg-background px-4 font-sans text-sm text-muted-foreground">
        {/* Usually gone before this shows, so moving between the two doesn't flash. */}
        <p role="status" className="opening">
          Opening…
        </p>
      </main>
    );
  }
  if (view.name === "switch") {
    return (
      <Door title="Switch accounts?" body={`You're signed in as ${view.current}. The Front Row wants to sign you in as ${view.next}.`}>
        <div className="mt-8 space-y-2.5">
          <Button
            size="lg"
            className="h-auto min-h-11 w-full font-semibold break-words whitespace-normal"
            onClick={() => {
              setView({ name: "working" });
              void send(view.pass, true).then((result) => show(view.pass, result));
            }}
          >
            Switch to {view.next}
          </Button>
          {/* A full page load on purpose: it clears the pass from memory. */}
          <Button size="lg" variant="outline" className="h-auto min-h-11 w-full break-words whitespace-normal" onClick={() => window.location.replace("/")}>
            Stay as {view.current}
          </Button>
        </div>
      </Door>
    );
  }
  return (
    <Door title="Couldn't sign you in" body={<span role="alert">{MESSAGES[view.reason]}</span>}>
      {/* A plain link: a full page load. */}
      <a href="/login" className="mt-8 inline-block text-sm font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
        Sign in with your email instead
      </a>
    </Door>
  );
}
