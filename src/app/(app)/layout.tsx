import type { ReactNode } from "react";
import { AppShell, type ShellData } from "@/components/shell/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { listMyFunnels } from "@/lib/funnels";
import { isAdmin } from "@/lib/mail/admin";
import { myUnread } from "@/lib/mail/inboxStore";
import { mySender } from "@/lib/mail/store";

// The menu needs a few things from the database. The page never waits for them:
// each shows when it's ready, and one that fails is simply left out.
async function shellData(): Promise<ShellData> {
  const [sender, unread, admin, funnels] = await Promise.all([
    mySender().catch(() => null),
    myUnread().catch(() => 0),
    isAdmin().catch(() => false),
    listMyFunnels().catch(() => []),
  ]);
  return { name: sender?.sender?.from_name ?? sender?.loginEmail ?? "", unread, admin, funnels: funnels.map(({ id, name }) => ({ id, name })) };
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AppShell data={shellData()}>{children}</AppShell>
      <Toaster position="bottom-center" />
    </>
  );
}
