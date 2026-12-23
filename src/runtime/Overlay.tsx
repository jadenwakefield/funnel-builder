"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRuntime } from "./context";
import { themeVars } from "./theme";

// Anything pinned to the screen (pop-ups, the button bar, the "unlocked" note)
// is drawn here, straight under <body>. Inside the page it could be pinned to
// the page instead of the screen: some browsers do that for a parent that's a
// size container or has an animation on it.
// Only used once the page is running, so there's never one in the server's HTML.
export function Overlay({ children }: { children: ReactNode }) {
  const { funnel } = useRuntime();
  const [body] = useState(() => (typeof document === "undefined" ? null : document.body));
  if (!body) return null;
  return createPortal(
    <div style={themeVars(funnel.theme)} className="font-[family-name:var(--fb-body-font)] text-[var(--fb-text)]">
      {children}
    </div>,
    body,
  );
}
