"use server";

import { refresh } from "next/cache";
import { EMAIL } from "@/lib/consent";
import { createClient } from "@/lib/supabase/server";

// The Emails pages' buttons. The artist always comes from the session.

export type FormState = { error?: string; saved?: boolean };

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function saveSender(_prev: FormState, form: FormData): Promise<FormState> {
  const name = field(form, "from_name").replace(/\s+/g, " ");
  const replyTo = field(form, "reply_to").toLowerCase();
  const address = field(form, "address").replace(/\s+/g, " ");
  if (!name || name.length > 60 || /[<>"]/.test(name)) return { error: "Enter the name fans know you by, up to 60 characters, without < > or quote marks." };
  if (!EMAIL.test(replyTo) || /[<>",;]/.test(replyTo)) return { error: "Enter a real email address for replies." };
  if (address.length > 200) return { error: "Keep the postal address under 200 characters." };
  const { error } = await (await createClient()).rpc("save_email_account", { p_from_name: name, p_reply_to: replyTo, p_address: address });
  if (error) return { error: "That didn't save. Try again." };
  refresh();
  return { saved: true };
}
