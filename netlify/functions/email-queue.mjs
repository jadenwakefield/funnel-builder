// Every 5 minutes, asks the builder to send any fan emails still waiting
// (src/app/api/email/run). Netlify runs this on the live site only. Without
// EMAIL_RUN_SECRET it does nothing.

export default async function emailQueue() {
  const base = process.env.NEXT_PUBLIC_APP_URL || process.env.URL;
  const secret = process.env.EMAIL_RUN_SECRET;
  if (!base || !secret) return;
  const res = await fetch(`${base.replace(/\/+$/, "")}/api/email/run`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(28_000),
  });
  if (!res.ok) console.error(JSON.stringify({ scope: "email", event: "timer_failed", status: res.status }));
}

export const config = { schedule: "*/5 * * * *" };
