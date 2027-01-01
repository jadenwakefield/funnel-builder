// One turn at keeping one artist's two lists the same (migration 0022). Fans who
// changed here go to Kit first, then whoever is new or gone in Kit comes here.
// No imports from the app, so it can be tested alone.
import { KitError, type Kit, type KitPerson, type Page, type Problem } from "./api.ts";

export type Job = { fan: string; rev: number; email: string; name: string | null; gone: boolean; dead: boolean };
export type Step = { kind: "active"; form?: number } | { kind: "cancelled" } | { kind: "complained" };
export type Pull = { began: string; since: string | null; steps: Step[]; after: string | null };
export type Row = { email: string; name: string | null; at: string | null };
export type Turn = { everyone: boolean; forms: number[]; pull: Pull | null; looked: string | null; full: string | null; due: boolean };

// What the sync needs from the database.
export type Store = {
  jobs(limit: number): Promise<Job[]>;
  done(job: Job): Promise<void>;
  take(kind: Step["kind"], rows: Row[]): Promise<void>;
  save(pull: Pull | null, finished: { full: boolean; began: string } | null): Promise<void>;
};

const HOUR = 60 * 60 * 1000;

// Everyone, once a day. In between, only what's new since the last look, with an
// hour to spare: Kit's lists can be 5 minutes behind.
export function planPull(t: Turn, now: Date): Pull {
  if (t.pull) return t.pull;
  const full = !t.full || !t.looked || now.getTime() - Date.parse(t.full) > 24 * HOUR;
  const active: Step[] = t.everyone ? [{ kind: "active" }] : t.forms.map((form) => ({ kind: "active", form }));
  return {
    began: now.toISOString(),
    since: full ? null : new Date(Date.parse(t.looked!) - HOUR).toISOString(),
    // Who's gone comes last, so nobody is brought in and left on.
    steps: [...active, { kind: "cancelled" }, ...(full ? [{ kind: "complained" } as const] : [])],
    after: null,
  };
}

const row = (p: KitPerson, at: string | null | undefined): Row => ({ email: p.email_address, name: p.first_name, at: at ?? null });

// Makes Kit agree with one fan. It only ever adds, fills in a missing name, or
// unsubscribes. Someone who unsubscribed in Kit is left alone: Kit only takes
// them back when they sign up there themselves.
export async function pushFan(kit: Kit, job: Job): Promise<"added" | "named" | "unsubscribed" | "same"> {
  if (job.dead && !job.gone) return "same";
  const there = await kit.find(job.email);
  if (job.gone) {
    if (there?.state !== "active") return "same";
    await kit.unsubscribe(there.id);
    return "unsubscribed";
  }
  if (!there) {
    await kit.save(job.email, job.name);
    return "added";
  }
  if (there.state === "active" && job.name && !there.first_name) {
    await kit.save(job.email, job.name);
    return "named";
  }
  return "same";
}

const is = (e: unknown, ...problems: Problem[]) => e instanceof KitError && problems.includes(e.problem);

const AT_ONCE = 4;
const BATCH = 20;
export const MAX_FANS = 50; // a turn: two requests each, and Kit takes 120 a minute

// Stops when it's out of time and carries on from there next turn. Throws a
// KitError when Kit won't go on; what's done so far is kept.
export async function syncTurn(kit: Kit, store: Store, turn: Turn, outOfTime: () => boolean, now = new Date()): Promise<{ pushed: number; pulled: number }> {
  let pushed = 0;
  let pulled = 0;

  for (let done = 0; done < MAX_FANS && !outOfTime(); ) {
    const jobs = await store.jobs(Math.min(BATCH, MAX_FANS - done));
    if (!jobs.length) break;
    done += jobs.length;
    for (let i = 0; i < jobs.length && !outOfTime(); i += AT_ONCE) {
      const results = await Promise.allSettled(
        jobs.slice(i, i + AT_ONCE).map(async (job) => {
          try {
            if ((await pushFan(kit, job)) !== "same") pushed++;
          } catch (e) {
            // Kit won't have this address, or has deleted them: asking again won't help.
            if (!is(e, "refused", "missing")) throw e;
          }
          await store.done(job);
        }),
      );
      const bad = results.find((r) => r.status === "rejected");
      if (bad) throw bad.reason;
    }
  }

  if (!turn.due) return { pushed, pulled };
  let pull = planPull(turn, now);
  while (pull.steps.length) {
    if (outOfTime()) {
      await store.save(pull, null);
      return { pushed, pulled };
    }
    const [step, ...rest] = pull.steps;
    const { since, after } = pull;
    const page: Page =
      step.kind !== "active"
        ? await kit[step.kind](after)
        : !step.form
          ? await kit.everyone(since, after)
          : await kit.formPeople(step.form, since, after).catch((e) => {
              if (is(e, "missing")) return { people: [], next: null }; // they deleted that form
              throw e;
            });
    let { next, people } = page;
    if (step.kind === "cancelled" && since) {
      // One with no date doesn't say how far back this is, so it never ends the look.
      const seen = (p: KitPerson) => !!p.canceled_at && Date.parse(p.canceled_at) < Date.parse(since);
      if (people.some(seen)) next = null; // the rest were seen before
      people = people.filter((p) => !seen(p));
    }
    if (people.length) await store.take(step.kind, people.map((p) => row(p, step.kind === "cancelled" ? p.canceled_at : (p.added_at ?? p.created_at))));
    pulled += people.length;
    pull = next ? { ...pull, after: next } : { ...pull, steps: rest, after: null };
    if (pull.steps.length) await store.save(pull, null);
  }
  await store.save(null, { full: pull.since === null, began: pull.began });
  return { pushed, pulled };
}
