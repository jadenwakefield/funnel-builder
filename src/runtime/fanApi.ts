"use client";

// What a live funnel page asks the builder about the fan on it (/api/fan): what
// they've done, a survey's questions, a party's details. The page is shown
// through an artist's own address, so these go to apiUrl().

import { createContext, useContext, useEffect, useState } from "react";
import { apiUrl } from "@/lib/site";
import type { Question, Sent } from "@/lib/surveys/survey";

export type Hello = { name: string; since: string | null; surveys: string[]; parties: string[] };

export type PublicSurvey = {
  title: string;
  intro: string;
  questions: Question[]; // only finished ones
  thanks: string;
  link_label: string;
  link_url: string;
  purpose: "survey" | "application";
  price: string;
  closed: boolean;
  decided: boolean; // an application the artist has said yes or no to
  artist: string;
};

export type PublicParty = {
  title: string;
  about: string;
  starts_at: string | null;
  minutes: number;
  replay: boolean; // there's one to watch
  closed: boolean;
  saved: boolean;
  artist: string;
};

// The country this visitor's connection is in, as a first guess for their mobile. "" when unknown.
export async function askCountry(): Promise<string> {
  try {
    const res = await fetch(apiUrl("/api/fan"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ do: "country" }), signal: AbortSignal.timeout(4000) });
    const v: unknown = res.ok ? await res.json() : "";
    return typeof v === "string" ? v : "";
  } catch {
    return "";
  }
}

const NO_NET = "No connection. Check your internet and try again.";

async function ask<T>(body: object): Promise<T> {
  const res = await fetch(apiUrl("/api/fan"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`fan: ${res.status}`);
  return (await res.json()) as T;
}

// null: this key belongs to nobody on this artist's list.
export const askHello = (funnel: string, slug: string, key: string) => ask<Hello | null>({ do: "hello", funnel, slug, key });
export const askSurvey = (id: string, key: string | null) => ask<PublicSurvey | null>({ do: "survey", id, key });
export const askParty = (id: string, key: string | null) => ask<PublicParty | null>({ do: "party", id, key });
export const askWatch = (id: string, key: string) => ask<{ url: string | null }>({ do: "watch", id, key });
export const sendAnswers = (id: string, key: string, given: Record<string, string[]>) => ask<Sent>({ do: "answer", id, key, given }).catch((): Sent => ({ ok: false, error: NO_NET }));
export const saveSpot = (id: string, key: string) => ask<Sent>({ do: "save", id, key }).catch((): Sent => ({ ok: false, error: NO_NET }));

// ---------- a survey or party made with a new funnel, before it's saved -----------------

export type Drafts = { surveys: Record<string, PublicSurvey>; parties: Record<string, PublicParty> };
export const DraftsContext = createContext<Drafts | null>(null);

export type Loaded<T> = { state: "loading" } | { state: "failed" } | { state: "gone" } | { state: "here"; it: T };

// `key` undefined: not known yet, so wait. null: nobody we know.
export function useLoaded<T>(id: string, key: string | null | undefined, draft: T | undefined, get: (id: string, key: string | null) => Promise<T | null>): [Loaded<T>, () => void] {
  const [got, setGot] = useState<{ for: string; r: Loaded<T> } | null>(null);
  const [turn, setTurn] = useState(0);
  const want = `${id}|${key}|${turn}`;
  useEffect(() => {
    if (draft || !id || key === undefined) return;
    let here = true;
    get(id, key).then(
      (it) => here && setGot({ for: want, r: it ? { state: "here", it } : { state: "gone" } }),
      () => here && setGot({ for: want, r: { state: "failed" } }),
    );
    return () => {
      here = false;
    };
  }, [id, key, draft, get, want]);
  const r: Loaded<T> = draft ? { state: "here", it: draft } : !id ? { state: "gone" } : got?.for === want ? got.r : { state: "loading" };
  return [r, () => setTurn((n) => n + 1)];
}

export const useDrafts = () => useContext(DraftsContext);
