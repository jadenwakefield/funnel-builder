"use server";

import { redirect } from "next/navigation";
import { saveSender, type FormState } from "@/app/(app)/emails/actions";
import { saveHandle } from "@/app/(app)/settings/linkActions";

// Saves a new artist's setup with the same two saves Settings uses, so the same
// rules apply. The link goes first: it's the one that can be taken.
export async function finishSetup(_prev: FormState, form: FormData): Promise<FormState> {
  if (form.has("handle")) {
    const link = await saveHandle({}, form);
    if (link.error) return { error: `Your link: ${link.error}` };
  }
  const sender = await saveSender({}, form);
  if (sender.error) return sender;
  redirect("/new");
}
