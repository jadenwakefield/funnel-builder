"use client";

import { Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { duplicateFunnel } from "@/app/actions/funnels";

// Copies a whole funnel into a new draft and opens it in the editor.
export function DuplicateButton({ funnelId, name }: { funnelId: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        title={`Duplicate "${name}"`}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await duplicateFunnel(funnelId);
            if (res.ok) router.push(`/edit/${res.id}`);
            else setError(res.error);
          })
        }
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-50"
      >
        <Copy className="size-3.5" /> {pending ? "Copying…" : "Duplicate"}
      </button>
      {error && (
        <span className="w-full text-xs text-red-700" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
