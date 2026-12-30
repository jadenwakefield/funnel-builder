import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { kit, kitApi, KitError, type Kit, type KitForm } from "./api";
import { unseal } from "./seal";
import { syncTurn, type Job, type Turn } from "./sync";

// Keeps artists' Kit and Fans lists the same (migration 0022, docs/KIT.md).
// Netlify's 5-minute timer runs it, and so does picking forms in Settings.

export function kitLog(event: string, more: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ scope: "kit", event, ...more })); // never fans or keys
}

const MINUTE = 60_000;
// How long to leave Kit alone after a problem. A wrong key stays wrong until the
// artist fixes it, which starts the sync again straight away.
const REST = { key: 24 * 60, access: 24 * 60, limit: 2, down: 5 } as const;

export async function runKit(budgetMs = 15_000): Promise<void> {
  const api = kitApi(process.env);
  const db = createAdminClient();
  if (!api || !db) return;
  const stopAt = Date.now() + budgetMs;
  const outOfTime = () => Date.now() > stopAt;

  while (!outOfTime()) {
    const { data, error } = await db.rpc("kit_claim");
    if (error) {
      if (error.code !== "PGRST202") kitLog("claim_failed", { code: error.code }); // PGRST202: before update 0022
      return;
    }
    if (!data) return;
    const turn = data as Turn & { artist: string; key: string };
    const link = (change: Record<string, unknown>) => db.from("kit_links").update(change).eq("artist_id", turn.artist);
    const must = async (what: string, q: PromiseLike<{ error: { code: string } | null }>) => {
      const r = await q;
      if (r.error) throw new Error(`${what} ${r.error.code}`);
    };
    let rest = 0;
    let problem: keyof typeof REST | null = null;
    let finished = false;
    try {
      const key = unseal(turn.key, process.env.SUPABASE_SERVICE_ROLE_KEY!, turn.artist);
      if (!key) throw new KitError("key", "can't read the saved key");
      const did = await syncTurn(
        kit(api, key),
        {
          async jobs(limit) {
            const r = await db.rpc("kit_jobs_take", { p_artist: turn.artist, p_limit: limit });
            if (r.error) throw new Error(`jobs ${r.error.code}`);
            return r.data as Job[];
          },
          done: (job) => must("done", db.rpc("kit_job_done", { p_fan: job.fan, p_rev: job.rev })),
          take: (kind, rows) => must("take", db.rpc("kit_take", { p_artist: turn.artist, p_kind: kind, p_rows: rows })),
          async save(pull, look) {
            finished = !!look;
            await must("save", link({ pull, ...(look ? { looked_at: look.began, ...(look.full ? { full_at: look.began } : {}) } : {}) }));
          },
        },
        turn,
        outOfTime,
      );
      if (did.pushed || did.pulled) kitLog("synced", did);
    } catch (e) {
      const why = e instanceof KitError ? e.problem : "down";
      problem = why === "refused" || why === "missing" ? "down" : why;
      rest = REST[problem];
      kitLog("held_back", { problem, message: (e as Error).message });
    }
    // A minute between turns keeps each artist inside Kit's 120 requests a minute.
    const now = Date.now();
    const next = problem ? now + rest * MINUTE : finished ? now + 4 * MINUTE : turn.due ? now : null;
    const saved = await link({ problem, busy_until: new Date(now + MINUTE).toISOString(), ...(next ? { next_at: new Date(next).toISOString() } : {}) });
    if (saved.error) return kitLog("save_failed", { code: saved.error.code });
  }
}

// Kit, as this artist. Null when it isn't connected or the key can't be read.
export async function kitFor(artistId: string): Promise<Kit | null> {
  const api = kitApi(process.env);
  const db = createAdminClient();
  if (!api || !db) return null;
  const { data } = await db.from("kit_links").select("key_sealed").eq("artist_id", artistId).maybeSingle();
  const key = data && unseal(data.key_sealed, process.env.SUPABASE_SERVICE_ROLE_KEY!, artistId);
  return key ? kit(api, key) : null;
}

// The artist's sign-up forms in Kit. Null when Kit doesn't answer.
export async function kitForms(artistId: string): Promise<KitForm[] | null> {
  try {
    return (await (await kitFor(artistId))?.forms()) ?? null;
  } catch {
    return null;
  }
}
