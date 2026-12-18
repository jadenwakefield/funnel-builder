"use client";

import { useFormStatus } from "react-dom";

// Buttons inside the Connections page's forms: they show they're working
// (Stripe can take a second), and Disconnect asks first.

export function GoButton({ children, busy }: { children: React.ReactNode; busy: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
    >
      {pending ? busy : children}
    </button>
  );
}

export function DisconnectButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(e) => {
        if (!window.confirm("Disconnect Stripe? Your funnels can't take payments until you connect again. Your Stripe account and its money stay as they are.")) e.preventDefault();
      }}
      className="rounded-md px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-60"
    >
      {pending ? "Disconnecting…" : "Disconnect"}
    </button>
  );
}
