"use client";

import { useEffect } from "react";

// Last step of a sign-in link: the tokens are after the # in the address,
// which only the browser can see. Hand them to the server, then go home.
let started = false; // once per page load (React runs effects twice while testing)

export default function FinishSignIn() {
  useEffect(() => {
    if (started) return;
    started = true;
    const p = new URLSearchParams(window.location.hash.slice(1));
    history.replaceState(null, "", window.location.pathname); // don't leave tokens in the address bar
    const access_token = p.get("access_token");
    const refresh_token = p.get("refresh_token");
    if (!access_token || !refresh_token) {
      window.location.replace("/login?error=link");
      return;
    }
    fetch("/auth/callback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token, refresh_token }),
    })
      .then((r) => window.location.replace(r.ok ? "/" : "/login?error=link"))
      .catch(() => window.location.replace("/login?error=link"));
  }, []);

  return (
    <main className="grid min-h-dvh place-items-center bg-zinc-100 px-4 font-sans text-sm text-zinc-600">
      <p role="status">Signing you in…</p>
    </main>
  );
}
