"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { builderBase } from "@/app/connections/origin";
import { leaveNote, pauseArtist, requireAdmin, restartArtist } from "@/lib/mail/admin";
import { runQueue } from "@/lib/mail/run";

// The admin pages' buttons. Each one checks again that this is an admin.

export type AdminState = { error?: string; done?: boolean };
const UUID = /^[0-9a-f-]{36}$/i;
const FAILED = "That didn't work. Try again.";

export async function pause(artistId: string, _prev: AdminState, form: FormData): Promise<AdminState> {
  await requireAdmin();
  const reason = String(form.get("reason") ?? "").trim().replace(/[.\s]+$/, "").slice(0, 500);
  if (!UUID.test(artistId) || !(await pauseArtist(artistId, reason))) return { error: FAILED };
  refresh();
  return { done: true };
}

export async function restart(artistId: string): Promise<void> {
  await requireAdmin();
  if (UUID.test(artistId) && (await restartArtist(artistId))) {
    const base = await builderBase();
    after(() => runQueue(base));
  }
  refresh();
}

export async function note(artistId: string, emailId: string | null, _prev: AdminState, form: FormData): Promise<AdminState> {
  await requireAdmin();
  const body = String(form.get("body") ?? "").trim().slice(0, 2000);
  if (!body) return { error: "Write your note first." };
  if (!UUID.test(artistId) || (emailId && !UUID.test(emailId)) || !(await leaveNote(artistId, emailId, body))) return { error: FAILED };
  refresh();
  return { done: true };
}
