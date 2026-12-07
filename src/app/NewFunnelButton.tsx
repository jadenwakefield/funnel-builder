"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createFunnel } from "@/app/actions/funnels";
import { starterFunnel } from "@/editor/store";

// New funnels start from the example (song, inbox, merch); everything can be changed.
export function NewFunnelButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await createFunnel(starterFunnel());
            if (res.ok) router.push(`/edit/${res.id}`);
            else setError(res.error);
          })
        }
        className="flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        <Plus className="size-4" /> {pending ? "Making it…" : "New funnel"}
      </button>
      {error && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
