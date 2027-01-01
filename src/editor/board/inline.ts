// Typing straight onto the page. Finds which of a block's settings the words
// under the pointer came from, lets the artist edit them there, and hands back
// the change. The words on the page are put back as they were before the
// change is applied, so React always finds what it drew.

import type { Props } from "@/lib/types";

// The smallest piece of text under the pointer.
export function textAt(root: HTMLElement, x: number, y: number): HTMLElement | null {
  let best: HTMLElement | null = null;
  let size = Infinity;
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    if (el.children.length || !el.textContent?.trim() || el instanceof SVGElement || el.closest("[aria-hidden=true]")) continue;
    if (el instanceof HTMLOptionElement || el instanceof HTMLTextAreaElement) continue;
    const r = el.getBoundingClientRect();
    if (x < r.left - 4 || x > r.right + 4 || y < r.top - 4 || y > r.bottom + 4) continue;
    if (r.width * r.height < size) {
      best = el;
      size = r.width * r.height;
    }
  }
  return best;
}

type Found = { patch: (words: string) => Props; many: boolean };
const LINKED = /^(https?:\/\/|\/|#|mailto:|tel:)/i;

// The setting these words came from: one that is exactly them, or one that has
// them in it once (a paragraph of a longer text, a line of a list).
export function settingFor(props: Props, words: string): Found | null {
  const paths: { path: (string | number)[]; value: string }[] = [];
  const walk = (v: unknown, path: (string | number)[]) => {
    if (typeof v === "string") {
      if (v.trim() && !LINKED.test(v)) paths.push({ path, value: v });
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
    else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => walk(x, [...path, k]));
  };
  walk(props, []);
  const same = paths.filter((p) => p.value.trim() === words);
  const within = same.length ? [] : paths.filter((p) => p.value.split(words).length === 2);
  const hit = same.length === 1 ? same[0] : within.length === 1 ? within[0] : null;
  if (!hit) return null;
  const [key, ...rest] = hit.path as [string, ...(string | number)[]];
  const put = (v: unknown, path: (string | number)[], next: string): unknown => {
    if (!path.length) return next;
    const [k, ...more] = path;
    if (Array.isArray(v)) return v.map((x, i) => (i === k ? put(x, more, next) : x));
    return { ...(v as object), [k]: put((v as Props)[k], more, next) };
  };
  return {
    many: hit.value.includes("\n"),
    patch: (next) => ({ [key]: put(props[key], rest, same.length ? next : hit.value.replace(words, () => next)) }),
  };
}

export function editInPlace(el: HTMLElement, props: Props, onDone: (patch: Props | null) => void): boolean {
  const before = el.textContent ?? "";
  const found = settingFor(props, before.trim());
  if (!found) return false;
  const nodes = [...el.childNodes];
  const words = nodes.map((n) => n.textContent);
  const asleep: HTMLElement[] = [];
  for (let p: HTMLElement | null = el; p; p = p.parentElement) if (p.inert) asleep.push(p);
  asleep.forEach((p) => (p.inert = false));

  el.contentEditable = "plaintext-only";
  el.dataset.editing = "";
  el.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);

  let done = false;
  const finish = (keep: boolean) => {
    if (done) return;
    done = true;
    const after = (el.innerText ?? "").replace(/\u00a0/g, " ").replace(/\n{2,}/g, "\n").trim();
    el.removeEventListener("blur", onBlur);
    el.removeEventListener("keydown", onKey);
    el.removeAttribute("contenteditable");
    delete el.dataset.editing;
    nodes.forEach((n, i) => (n.textContent = words[i]));
    el.replaceChildren(...nodes);
    asleep.forEach((p) => (p.inert = true));
    window.getSelection()?.removeAllRanges();
    onDone(keep && after !== before.trim() ? found.patch(found.many ? after : after.replace(/\n/g, " ")) : null);
  };
  const onBlur = () => finish(true);
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") finish(false);
    // Inside a button, the space bar would press it.
    if (e.key === " " && el.closest("button")) {
      e.preventDefault();
      document.execCommand("insertText", false, " ");
    }
    if (e.key === "Enter" && !(e.shiftKey && found.many)) {
      e.preventDefault();
      finish(true);
    }
  };
  el.addEventListener("blur", onBlur);
  el.addEventListener("keydown", onKey);
  return true;
}
