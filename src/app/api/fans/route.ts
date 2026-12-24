import { listMyFans } from "@/lib/fans";
import { createClient } from "@/lib/supabase/server";

// Fans as a spreadsheet (CSV) for the signed-in artist. RLS: their own only.

// Stop spreadsheet apps running a cell as a formula (=, +, -, @).
const cell = (v: string | null) => {
  const t = v ?? "";
  const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Sign in first.", { status: 401 });

  const fans = await listMyFans().catch(() => null);
  if (!fans) return new Response("Couldn't load your fans. Try again in a minute.", { status: 503 });
  const rows = [
    ["Email", "First name", "Mobile", "City", "Funnel", "Joined", "Subscribed", "Consent they agreed to"],
    ...fans.map((f) => [f.email, f.name, f.phone, f.city, f.funnel, f.joinedAt, f.unsubscribedAt ? "No (unsubscribed)" : "Yes", f.consent]),
  ];
  const csv = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="fans-${date}.csv"`,
      "cache-control": "no-store",
    },
  });
}
