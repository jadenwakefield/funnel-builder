import type { Metadata } from "next";

// Artists' unlock pages (src/unlock). Separate from the builder and its funnels.
export const metadata: Metadata = { title: "Listen" };

export default function UnlockLayout({ children }: LayoutProps<"/unlock">) {
  return children;
}
