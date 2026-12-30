import type { Metadata } from "next";
import { Door } from "@/components/shell/door";

export const metadata: Metadata = { title: "Nearly done" };

// Shown after the first of the two links that change a sign-in email.
export default function NearlyPage() {
  return <Door title="Nearly done" body="That's one of the two links. Now open your other inbox and press the link there. Until then, you still sign in with your old email." />;
}
