"use client";

// Dark is the default, light is a choice, the same as Artist OS. The choice is
// data-theme on <html>, set before the page paints by THEME_SCRIPT (theme-script.ts).
// Fans' pages ignore it: globals.css only reads it on an artist's page.

import { useSyncExternalStore } from "react";
import { Switch } from "@/components/ui/switch";
import { THEME_KEY } from "./theme-script";

const CHANGED = "theme-changed";
const now = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

function subscribe(tell: () => void) {
  // Another tab changed it.
  const other = (e: StorageEvent) => {
    if (e.key === THEME_KEY) show(e.newValue === "light");
  };
  window.addEventListener(CHANGED, tell);
  window.addEventListener("storage", other);
  return () => {
    window.removeEventListener(CHANGED, tell);
    window.removeEventListener("storage", other);
  };
}

function show(light: boolean) {
  if (light) document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  window.dispatchEvent(new Event(CHANGED));
}

export const useTheme = () => useSyncExternalStore<"light" | "dark">(subscribe, now, () => "dark");

export function ThemeSwitch() {
  const light = useTheme() === "light";
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <label htmlFor="theme-light" className="text-sm font-medium">
          Light theme
        </label>
        <p className="text-sm text-muted-foreground">Dark is the default. Light is easier to read outdoors. Your fans&apos; pages don&apos;t change.</p>
      </div>
      <Switch
        id="theme-light"
        checked={light}
        onCheckedChange={(on) => {
          show(on);
          try {
            localStorage.setItem(THEME_KEY, on ? "light" : "dark");
          } catch {
            // Storage is blocked: it still changes, until the page is opened again.
          }
        }}
      />
    </div>
  );
}
