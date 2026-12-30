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
    const changed = p.get("type") === "email_change";
    // Changing a sign-in email takes a press in both inboxes. After the first,
    // Supabase sends a message here and no tokens.
    if (!access_token && p.get("message")) {
      window.location.replace("/auth/nearly");
      return;
    }
    if (!access_token || !refresh_token) {
      window.location.replace("/login?error=link");
      return;
    }
    fetch("/auth/callback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token, refresh_token }),
    })
      .then((r) => window.location.replace(!r.ok ? "/login?error=link" : changed ? "/settings?email=changed" : "/"))
      .catch(() => window.location.replace("/login?error=link"));
  }, []);

  return (
    <main data-app className="grid min-h-dvh place-items-center bg-background px-4 font-sans text-sm text-muted-foreground">
      <p role="status">Signing you in…</p>
    </main>
  );
}
