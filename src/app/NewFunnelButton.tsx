"use client";

import { Music, Plus, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createFunnel } from "@/app/actions/funnels";
import { starterFunnel, type StarterKind } from "@/editor/store";

// New funnels start from an example (song or music video, then inbox, then
// merch). Everything in it can be changed.
export function NewFunnelButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [making, setMaking] = useState<StarterKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const make = (kind: StarterKind) =>
    start(async () => {
      setError(null);
      setMaking(kind);
      const res = await createFunnel(starterFunnel(kind));
      if (res.ok) router.push(`/edit/${res.id}`);
      else {
        setError(res.error);
        setMaking(null);
      }
    });
  const btn = "flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold disabled:opacity-60";
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <Plus className="size-4" /> New funnel
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button type="button" disabled={pending} onClick={() => make("video")} className={`${btn} bg-blue-600 text-white`}>
          <Video className="size-4" /> {making === "video" ? "Making it…" : "Start with a music video"}
        </button>
        <button type="button" disabled={pending} onClick={() => make("song")} className={`${btn} border border-zinc-300 bg-white text-zinc-900`}>
          <Music className="size-4" /> {making === "song" ? "Making it…" : "Start with a song"}
        </button>
      </div>
      {error && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
