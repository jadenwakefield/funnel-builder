import type { Metadata } from "next";
import { Suspense } from "react";
import { builderBase } from "@/app/connections/origin";
import { Page, PageHeader } from "@/components/shell/page";
import { ErrorState, LoadingState } from "@/components/shell/states";
import { myAddress } from "@/lib/funnels";
import { listTowns, myRoom } from "@/lib/room/mine";
import { look, roomUrl } from "@/lib/room/run";
import { APP_LOOK } from "@/room/look";
import { ArtistRoom } from "./ArtistRoom";
import { RoomSettings } from "./RoomSettings";
import { Tabs } from "./Tabs";

export const metadata: Metadata = { title: "Side Stage" };

// The artist in their own Side Stage (docs/SIDE-STAGE.md). Until they open it, this
// page is where they name it.
export default function SideStagePage() {
  return (
    <Page>
      <Suspense fallback={<LoadingState label="Opening your room" />}>
        <Body />
      </Suspense>
    </Page>
  );
}

async function Body() {
  const { artist, name, settings } = await myRoom();
  if (!settings?.open)
    return (
      <>
        <PageHeader title="Side Stage" description={settings ? "Your room is shut. Everything in it is still here, and opens when you do." : "A room of your own, for the people on your email list. Drop songs in it first, talk with them, and see where in the world they are. They get in from a button in your email, with no password."} />
        <RoomSettings isNew start={settings ?? { name: "", welcome: "", open: false, fansTalk: true }} />
      </>
    );
  const [first, list, { handle }, base] = await Promise.all([look({ artist, member: null }), listTowns(artist), myAddress(name), builderBase()]);
  if (!first.ok || !first.data) return <ErrorState title="Your room didn't load" body="Everything in it is safe. Refresh to try again." />;
  return (
    <div style={APP_LOOK} className="space-y-4">
      <Tabs here="room" />
      <ArtistRoom first={first.data} artist={name} list={list} link={roomUrl(handle ?? "", base)} />
    </div>
  );
}
