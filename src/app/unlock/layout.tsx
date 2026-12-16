import type { Metadata } from "next";

// The /unlock funnel (src/unlock). Separate from the builder and its funnels.
export const metadata: Metadata = {
  title: { default: "Unlock · Jaden Wakefield", template: "%s · Jaden Wakefield" },
  description: "Listen to an unreleased song and unlock a free gift.",
};

export default function UnlockLayout({ children }: LayoutProps<"/unlock">) {
  return children;
}
