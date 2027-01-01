import type { Block, Funnel, Step } from "./types";
import { allBlocks, newId } from "./tree.ts";

// How a funnel's pages lead to each other: every button, form, survey and
// countdown that sends a fan to another page. The editor draws these as lines.

export type FlowLink = { from: string; blockId: string; to: string; how: "press" | "join" | "answer" | "wait" };

const str = (v: unknown) => (typeof v === "string" ? v : "");
const ACTS = new Set<Block["type"]>(["button", "reward", "bar"]);

export function flowOf(funnel: Funnel): FlowLink[] {
  const ids = new Set(funnel.steps.map((s) => s.id));
  const out: FlowLink[] = [];
  funnel.steps.forEach((step, i) => {
    const add = (b: Block, to: string | undefined, how: FlowLink["how"], from = b.id) => {
      if (!to || to === step.id || !ids.has(to)) return;
      if (!out.some((l) => l.blockId === from && l.to === to)) out.push({ from: step.id, blockId: from, to, how });
    };
    const blocks = allBlocks(step.blocks);
    for (const b of blocks) {
      const p = b.props;
      if (ACTS.has(b.type)) {
        if (p.action === "next") add(b, funnel.steps[i + 1]?.id, "press");
        if (p.action === "step") add(b, str(p.step), "press");
      }
      if (b.type === "countdown" && p.atZero === "step") add(b, str(p.step), "wait");
      if (b.type === "survey") add(b, str(p.after), "answer");
      if (b.type === "form" && p.after === "step") {
        // A pop-up form has no place on the page, so its line starts at what opens it.
        const opener = p.display === "popup" || p.display === "card" ? blocks.find((x) => x !== b && ACTS.has(x.type) && x.props.action === "form" && x.props.form === b.id) : undefined;
        add(b, str(p.afterStep), "join", opener?.id);
      }
    }
  });
  return out;
}

// A copy of a page's blocks with ids of their own. Whatever pointed at another
// block on the page (an unlock, a button's form) points at the copy of it.
export function copyBlocks(blocks: Block[]): Block[] {
  let json = JSON.stringify(blocks);
  for (const b of allBlocks(blocks)) json = json.replaceAll(JSON.stringify(b.id), JSON.stringify(newId()));
  const strip = (list: Block[]): Block[] => list.map((b) => ({ ...b, test: undefined, ...(b.children && { children: b.children.map(strip) }) })); // one A/B test at a time
  return strip(JSON.parse(json));
}

// The pages nothing leads to, so fans can only reach them by their address.
export function unreached(funnel: Funnel, links = flowOf(funnel)): Step[] {
  return funnel.steps.slice(1).filter((s) => !links.some((l) => l.to === s.id));
}
