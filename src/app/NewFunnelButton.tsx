import { Plus } from "lucide-react";
import Link from "next/link";

export function NewFunnelButton() {
  return (
    <Link href="/new" className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
      <Plus className="size-4" aria-hidden /> New funnel
    </Link>
  );
}
