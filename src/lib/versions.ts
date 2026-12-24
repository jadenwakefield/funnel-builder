// What changed between two copies of a funnel, in plain words. Used by the
// version list and to know if the draft has anything new to publish. Pure.
import type { Block, Funnel, Step } from "@/lib/types";

type Doc = Pick<Funnel, "name" | "theme" | "steps">;

// The same text for the same content: the database gives keys back in its own
// order, and an empty setting is the same as no setting.
export function text(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(text).join()}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined && o[k] !== null)
      .sort()
      .map((k) => `${k}:${text(o[k])}`)
      .join()}}`;
  }
  return JSON.stringify(v) ?? "";
}

type Placed = { block: Block; step: Step };

function placed(doc: Doc): Map<string, Placed> {
  const all = new Map<string, Placed>();
  const walk = (blocks: Block[], step: Step) => {
    for (const block of blocks) {
      all.set(`${step.id}/${block.id}`, { block, step });
      for (const list of block.children ?? []) walk(list, step);
    }
  };
  for (const step of doc.steps) walk(step.blocks, step);
  return all;
}

const own = (b: Block) => text({ type: b.type, props: b.props, style: b.style, unlock: b.unlock });

// Where every page and block sits, leaving out the ones that came or went.
function layout(doc: Doc, other: Doc, keep: Map<string, Placed>): string {
  const walk = (blocks: Block[], step: Step): string =>
    blocks
      .filter((b) => keep.has(`${step.id}/${b.id}`))
      .map((b) => `${b.id}(${(b.children ?? []).map((l) => walk(l, step)).join("|")})`)
      .join();
  return doc.steps
    .filter((s) => other.steps.some((o) => o.id === s.id))
    .map((s) => `${s.id}:${walk(s.blocks, s)}`)
    .join(";");
}

// "Hero, Links and 2 more"
function list(names: string[]): string {
  const once = [...new Set(names)];
  if (once.length > 3) return `${once.slice(0, 2).join(", ")} and ${once.length - 2} more`;
  return once.length > 1 ? `${once.slice(0, -1).join(", ")} and ${once.at(-1)}` : (once[0] ?? "");
}

// nameOf: a block's name in the editor ("Tour dates"). Empty: nothing changed.
export function describeChanges(before: Doc, after: Doc, nameOf: (type: Block["type"]) => string): string[] {
  const out: string[] = [];
  const say = (verb: string, names: string[]) => names.length && out.push(`${verb} ${list(names)}`);

  const oldSteps = new Map(before.steps.map((s) => [s.id, s]));
  const newSteps = new Map(after.steps.map((s) => [s.id, s]));
  const page = (s: Step) => `the "${s.name}" page`;
  say("Added", after.steps.filter((s) => !oldSteps.has(s.id)).map(page));
  say("Removed", before.steps.filter((s) => !newSteps.has(s.id)).map(page));

  const [was, is] = [placed(before), placed(after)];
  // Blocks on a page that came or went are covered by the page's own line.
  const names = (from: Map<string, Placed>, test: (key: string, p: Placed) => boolean) =>
    [...from].filter(([k, p]) => oldSteps.has(p.step.id) && newSteps.has(p.step.id) && test(k, p)).map(([, p]) => nameOf(p.block.type));
  say("Added", names(is, (k) => !was.has(k)));
  say("Removed", names(was, (k) => !is.has(k)));
  const testWas = (k: string) => was.get(k)?.block.test;
  say("Changed", names(is, (k, { block: b }) => was.has(k) && (own(was.get(k)!.block) !== own(b) || (!!b.test && !!testWas(k) && text(b.test.props) !== text(testWas(k)!.props)))));
  say("Started an A/B test on", names(is, (k, p) => !!p.block.test && !testWas(k)));
  say("Ended the A/B test on", names(is, (k, p) => !p.block.test && !!testWas(k)));

  if (layout(before, after, is) !== layout(after, before, was)) out.push("Moved things around");
  if (after.steps.some((s) => oldSteps.has(s.id) && (oldSteps.get(s.id)!.name !== s.name || oldSteps.get(s.id)!.slug !== s.slug))) out.push("Renamed a page");
  if (text(before.theme) !== text(after.theme)) out.push("Changed the look, share or ad settings");
  if (before.name !== after.name) out.push("Renamed the funnel");
  return out;
}
