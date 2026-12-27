import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense, type ReactNode } from "react";
import { DEFAULT_THEME } from "@/editor/theme";
import { funnelUrl, pageRoot, type Address } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { isId } from "@/lib/surveys/survey";
import type { Theme } from "@/lib/types";
import { themeVars } from "@/runtime/theme";
import { PartyVisit } from "./PartyVisit";

// A listening party, opened from an email: /e/{party}?m={that email's id}. The id
// says who they are, so saving a spot or getting in is one press. Opening the
// page saves nothing.

export const metadata: Metadata = { title: "Listening party", robots: { index: false }, referrer: "no-referrer" };

export default function PartyPage({ params, searchParams }: PageProps<"/e/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0b0b0c]" />}>
      <Open params={params} searchParams={searchParams} />
    </Suspense>
  );
}

type Opened = { title: string; about: string; starts_at: string | null; minutes: number; replay: boolean; closed: boolean; fan: boolean; saved: boolean; artist: string | null; theme: Partial<Theme> | null; page: string | null };

async function Open({ params, searchParams }: Pick<PageProps<"/e/[id]">, "params" | "searchParams">) {
  await io();
  const [{ id }, { m }] = await Promise.all([params, searchParams]);
  const admin = createAdminClient();
  const key = isId(m) ? m : null;
  const { data, error } = isId(id) && admin ? await admin.rpc("event_open", { p_event: id, p_key: key }) : { data: null, error: null };
  const p = data as Opened | null;
  const theme = { ...DEFAULT_THEME, ...p?.theme };
  const { data: address } = p?.page && admin ? await admin.rpc("event_address", { p_event: id }) : { data: null };
  // Before database update 0020 there's no address, and everyone is on the first artist's site.
  const root = pageRoot((address as Address | null) ?? { handle: null, host: null, site: true });
  if (error) return <Look theme={theme}><Say title="That didn't load" words="Try the button in the email again in a minute." /></Look>;
  if (!p) return <Look theme={theme}><Say title="This link isn't right" words="Go back to the email and press the button again." /></Look>;
  return (
    <Look theme={theme}>
      <PartyVisit
        id={id}
        party={{ title: p.title, about: p.about, starts_at: p.starts_at, minutes: p.minutes, replay: p.replay, closed: p.closed, saved: p.saved, artist: p.artist ?? "" }}
        fanKey={p.fan ? key : null}
        page={p.page ? funnelUrl(root, p.page) : null}
      />
    </Look>
  );
}

function Say({ title, words }: { title: string; words: string }) {
  return (
    <>
      <h1 className="text-center text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-center text-[var(--fb-muted)]">{words}</p>
    </>
  );
}

function Look({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <main style={{ ...themeVars(theme), fontFamily: "var(--fb-body-font)" }} className="flex min-h-dvh flex-col bg-[var(--fb-bg)] px-5 py-10 text-[var(--fb-text)] sm:justify-center">
      <div className="mx-auto w-full max-w-md">{children}</div>
    </main>
  );
}
