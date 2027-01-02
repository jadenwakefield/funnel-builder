"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FieldGroup, Panel } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { MAX_WORDS, ROOM_NAME } from "@/lib/room/room";
import { call } from "@/room/api";

export type Settings = { name: string; welcome: string; open: boolean; fansTalk: boolean };

// The room's name, welcome and who can talk. isNew: the first time, where the
// button opens it.
export function RoomSettings({ start, isNew }: { start: Settings; isNew?: boolean }) {
  const router = useRouter();
  const [now, setNow] = useState(start);
  const [busy, setBusy] = useState(false);
  const save = async (next: Settings, said: string) => {
    setBusy(true);
    const a = await call({ as: "artist" }, "save", next);
    setBusy(false);
    if (!a.ok) return toast.error(a.error);
    setNow(next);
    toast.success(said);
    router.refresh();
    if (next.open && !start.open) router.push("/side-stage");
  };
  return (
    <div className="space-y-5">
      <Panel>
        <FieldGroup id="room-name" title="Name" description="What fans see over the door.">
          <Input aria-labelledby="room-name-h" value={now.name} maxLength={MAX_WORDS.name} placeholder={ROOM_NAME} onChange={(e) => setNow({ ...now, name: e.target.value })} />
          <p className="mt-2 text-[0.8125rem] text-muted-foreground">Leave it empty to use {ROOM_NAME}.</p>
        </FieldGroup>
        <FieldGroup id="room-welcome" title="Welcome" description="One or two lines at the top, in your own words.">
          <Textarea aria-labelledby="room-welcome-h" value={now.welcome} maxLength={MAX_WORDS.welcome} rows={3} placeholder="Glad you're here. New songs land in here first." onChange={(e) => setNow({ ...now, welcome: e.target.value })} />
        </FieldGroup>
        <FieldGroup id="room-talk" title="Fans can talk" description="Turn it off for a break. They can still listen, vote and love things.">
          <Switch aria-labelledby="room-talk-h" checked={now.fansTalk} onCheckedChange={(fansTalk) => setNow({ ...now, fansTalk })} />
        </FieldGroup>
      </Panel>
      <div className="flex flex-wrap items-center gap-2">
        {now.open && !isNew ? (
          <>
            <Button className="font-semibold" disabled={busy} onClick={() => void save(now, "Saved")}>
              Save
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => void save({ ...now, open: false }, "The room is shut. Nothing in it is lost.")}>
              Shut the room
            </Button>
          </>
        ) : (
          <Button className="font-semibold" disabled={busy} onClick={() => void save({ ...now, open: true }, "Your room is open")}>
            Open the room
          </Button>
        )}
      </div>
    </div>
  );
}
