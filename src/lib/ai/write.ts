import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { io } from "next/cache";
import * as z from "zod/v4";
import type { Kit } from "@/editor/extras";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { batches, rewrite, slots, type Slot } from "./words";

// Rewrites a new funnel's words to suit the artist, with Claude. Off until
// ANTHROPIC_API_KEY is set. The artist reads everything before it goes live.

export const canWrite = () => !!process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.AI_MODEL || "claude-opus-5-6";
const SHARE = Number(process.env.AI_MONTHLY_LIMIT) || 30; // times per artist in 30 days
export const LONGEST_ABOUT = 3000;

const Words = z.object({ words: z.array(z.object({ id: z.string(), text: z.string() })) });

const SYSTEM = `You write for a music artist, in their voice, to their own fans. You're given what the artist told us about themself, and a set of ready-made words from their new fan page and emails. Rewrite each one so it suits this artist.

What's true comes only from what the artist told us. Never add an event, place, person, date, number, award, price, promise or feeling they didn't mention. If they told you little, change little: ordinary words that are true beat colourful ones that aren't.

Some words have gaps in curly brackets, like {What was going on when you wrote it?}. They mark something only the artist can say.
- If what they told us clearly answers a gap, replace the gap with their answer, in their voice.
- If it doesn't, leave the gap exactly as it is, character for character.
- {name} is the fan's first name. Always leave it where a greeting uses it.
- Never make a new gap.

How to write:
- As the artist, in the first person, to one fan. The way they'd talk to a friend: short, plain sentences.
- Match how the artist writes, including their spelling.
- No hype, no exclamation marks, no emoji, no dashes between clauses, no hashtags.
- Keep each one's job and rough length. A heading stays a heading. Keep the line breaks and the sign-off in emails.
- Don't add links, and don't mention AI, templates or gaps.

Give back every id you were given, each once.`;

type Outcome = { ok: true; kit: Kit } | { ok: false; error: string };
const LATER = "The AI couldn't write this one just now. Try again, or make it with our usual words.";

async function ask(client: Anthropic, facts: string, list: Slot[]): Promise<{ words: { id: string; text: string }[]; tokensIn: number; tokensOut: number } | null> {
  try {
    const message = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(Words) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `<what_the_artist_told_us>\n${facts}\n</what_the_artist_told_us>\n\n<words_to_rewrite>\n${JSON.stringify(list.map(({ id, what, text, max }) => ({ id, what, longest: max, text })), null, 1)}\n</words_to_rewrite>`,
        },
      ],
    });
    const used = { tokensIn: message.usage.input_tokens, tokensOut: message.usage.output_tokens };
    // Declined, cut short, or not in the shape we asked for: nothing in it is used.
    if (message.stop_reason !== "end_turn" || !message.parsed_output) {
      log("ai_no_words", { reason: message.stop_reason });
      return { words: [], ...used };
    }
    return { words: message.parsed_output.words, ...used };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) log("ai_key_refused", { status: e.status });
    else if (e instanceof Anthropic.RateLimitError) log("ai_busy", { status: e.status });
    else if (e instanceof Anthropic.APIConnectionTimeoutError) log("ai_too_slow", {});
    else if (e instanceof Anthropic.APIError) log("ai_failed", { status: e.status, type: e.type });
    else log("ai_failed", { kind: e instanceof Error ? e.name : "unknown" }); // e.g. an answer that isn't JSON
    return null;
  }
}

// Never the words themselves, or who they were for.
const log = (event: string, more: Record<string, unknown>) => console.log(JSON.stringify({ event, ...more }));

export async function suitTo(artistId: string, kit: Kit, facts: string): Promise<Outcome> {
  const db = createAdminClient();
  if (!canWrite() || !db) return { ok: false, error: LATER };
  const list = slots(kit);
  if (!list.length) return { ok: true, kit };
  const { data: use, error } = await db.rpc("ai_start", { p_artist: artistId, p_limit: SHARE });
  if (error) return { ok: false, error: LATER };
  if (!use) return { ok: false, error: "You've used the AI a lot this month, so it's having a rest. Make this one with our usual words." };

  // The page has about 60 seconds before the host gives up on it, so one try each.
  const client = new Anthropic({ timeout: 50_000, maxRetries: 0 });
  const got = await Promise.all(batches(list).map((b) => ask(client, facts, b)));
  const sum = (key: "tokensIn" | "tokensOut") => got.reduce((n, g) => n + (g?.[key] ?? 0), 0);
  await db.from("ai_uses").update({ tokens_in: sum("tokensIn"), tokens_out: sum("tokensOut") }).eq("id", use);
  const done = rewrite(kit, new Map(got.flatMap((g) => g?.words ?? []).map((w) => [w.id, w.text])), facts);
  log("ai_wrote", { asked: list.length, answered: done.answered, changed: done.changed });
  return done.answered ? { ok: true, kit: done.kit } : { ok: false, error: LATER };
}

// What the artist told us last time, so they only write it once.
export async function myAbout(): Promise<string> {
  await io();
  const { data } = await (await createClient()).from("artist_about").select("about").maybeSingle();
  return data?.about ?? "";
}
