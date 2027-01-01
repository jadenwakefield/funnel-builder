import type { Metadata } from "next";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import { myRoom } from "@/lib/room/mine";
import { RoomSettings } from "../RoomSettings";
import { Tabs } from "../Tabs";

export const metadata: Metadata = { title: "Side Stage settings" };

export default function RoomSettingsPage() {
  return (
    <Page>
      <PageHeader title="Settings" description="Your room's name, and who can talk in it.">
        <Tabs here="settings" />
      </PageHeader>
      <Suspense fallback={<LoadingState label="Loading" />}>
        <Form />
      </Suspense>
    </Page>
  );
}

async function Form() {
  const { settings } = await myRoom();
  return <RoomSettings start={settings ?? { name: "", welcome: "", open: false, fansTalk: true }} />;
}
