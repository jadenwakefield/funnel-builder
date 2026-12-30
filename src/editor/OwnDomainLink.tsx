"use client";

import { useContext, type ReactNode } from "react";
import { OwnContext } from "./OwnPicker";

// Points to where an artist connects a domain of their own (Settings, Your links).
// Shows nothing if they already have, or if this builder can't do it yet.
export function OwnDomainLink({ before, className }: { before?: ReactNode; className: string }) {
  if (!useContext(OwnContext)?.offerDomain) return null;
  return (
    <p className={className}>
      {before}
      <a href="/settings#links" target="_blank" rel="noopener" className="font-medium text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
        Use your own domain
      </a>
    </p>
  );
}
