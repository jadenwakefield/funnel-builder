"use client";

import { createContext, useContext } from "react";

// What the page needs to talk to its room: a fan names the room, the artist is
// known by their sign-in (src/lib/room/visit.ts).
export type Place = { as: "artist" } | { room: string };
export const PlaceContext = createContext<Place>({ as: "artist" });
export const usePlace = () => useContext(PlaceContext);

export type Answer<T> = { ok: true; data: T } | { ok: false; error: string; status: number; way?: string };

export async function call<T = unknown>(place: Place, what: string, body: Record<string, unknown> = {}): Promise<Answer<T>> {
  try {
    const res = await fetch("/api/room", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, ...place, do: what }), signal: AbortSignal.timeout(20_000) });
    const data = (await res.json().catch(() => null)) as (T & { error?: string; way?: string }) | null;
    if (res.ok && data) return { ok: true, data };
    return { ok: false, error: data?.error ?? "That didn't work. Try again.", status: res.status, way: data?.way };
  } catch {
    return { ok: false, error: "That didn't go through. Check your internet.", status: 0 };
  }
}

export const songSrc = (place: Place, post: string, keep = false) => `/api/room/song/${post}?${new URLSearchParams("as" in place ? { as: "artist" } : { room: place.room })}${keep ? "&keep=1" : ""}`;
