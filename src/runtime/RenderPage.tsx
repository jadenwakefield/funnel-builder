"use client";

// Draws a page from its JSON. The editor canvas and the visitor's page both
// use this, so what you see in the editor is what visitors get.
// The editor adds its own selection and drag handles through ShellContext.

import { createContext, useContext, useEffect, type CSSProperties, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { REGISTRY } from "@/blocks/registry";
import type { Block, BlockStyle, Theme } from "@/lib/types";
import type { ListRef } from "@/lib/tree";
import { formatSeconds, lockStatus, useRuntime } from "./context";

// ---------- theme ------------------------------------------------------------

const FONTS = {
  sans: 'var(--font-geist-sans), ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: "ui-monospace, Menlo, Consolas, monospace",
};
const RADIUS = { none: "0px", s: "6px", m: "12px", l: "22px" };

export function themeVars(t: Theme): CSSProperties {
  return {
    "--fb-bg": t.background,
    "--fb-surface": t.surface,
    "--fb-text": t.text,
    "--fb-muted": t.muted,
    "--fb-accent": t.accent,
    "--fb-accent-text": t.accentText,
    "--fb-radius": RADIUS[t.radius],
    "--fb-heading-font": FONTS[t.headingFont],
    "--fb-body-font": FONTS[t.bodyFont],
  } as CSSProperties;
}

export function PageRoot({ theme, children, className = "" }: { theme: Theme; children: ReactNode; className?: string }) {
  return (
    <div
      style={themeVars(theme)}
      className={`@container bg-[var(--fb-bg)] text-[var(--fb-text)] font-[family-name:var(--fb-body-font)] ${className}`}
    >
      <div className="mx-auto w-full max-w-5xl px-5 py-8 @xl:px-8 @xl:py-12">{children}</div>
    </div>
  );
}

// ---------- editor hooks -----------------------------------------------------

export type Shell = {
  List?: (p: { listRef: ListRef; blocks: Block[]; children: ReactNode }) => ReactNode;
  Item?: (p: { block: Block; listRef: ListRef; index: number; children: ReactNode }) => ReactNode;
};
export const ShellContext = createContext<Shell>({});

// ---------- style ------------------------------------------------------------
// Class names are written out in full so Tailwind can find them.

const SPACE_ABOVE = { none: "pt-0", s: "pt-2", m: "pt-5", l: "pt-10" };
const SPACE_BELOW = { none: "pb-0", s: "pb-2", m: "pb-5", l: "pb-10" };
const WIDTH = { narrow: "max-w-md mx-auto", normal: "max-w-2xl mx-auto", full: "w-full" };
const COLOUR = { text: "", muted: "text-[var(--fb-muted)]", accent: "text-[var(--fb-accent)]" };
// Phone = page narrower than 640px. In the editor hidden blocks stay, faded.
const HIDE_PHONE = { live: "@max-[639px]:hidden", editor: "@max-[639px]:opacity-30" };
const HIDE_DESKTOP = { live: "@min-[640px]:hidden", editor: "@min-[640px]:opacity-30" };

function styleClasses(s: BlockStyle, editor: boolean) {
  const mode = editor ? "editor" : "live";
  return [
    SPACE_ABOVE[s.spaceAbove],
    SPACE_BELOW[s.spaceBelow],
    WIDTH[s.width],
    s.align === "center" ? "text-center" : "text-left",
    COLOUR[s.textColour],
    s.hideOnPhone ? HIDE_PHONE[mode] : "",
    s.hideOnDesktop ? HIDE_DESKTOP[mode] : "",
  ].join(" ");
}

// ---------- blocks -----------------------------------------------------------

export function BlockList({ blocks, listRef }: { blocks: Block[]; listRef: ListRef }) {
  const shell = useContext(ShellContext);
  const items = blocks.map((b, i) => <BlockView key={b.id} block={b} listRef={listRef} index={i} />);
  return shell.List ? (
    <shell.List listRef={listRef} blocks={blocks}>
      {items}
    </shell.List>
  ) : (
    <>{items}</>
  );
}

function BlockView({ block, listRef, index }: { block: Block; listRef: ListRef; index: number }) {
  const rt = useRuntime();
  const shell = useContext(ShellContext);
  const def = REGISTRY[block.type];
  const editor = rt.mode === "editor";
  const lock = lockStatus(block, rt);
  const hiddenUntilUnlocked = !lock.unlocked && block.unlock?.whileLocked === "hide";
  const hasLock = !!block.unlock?.when.length;
  const { rememberUnlock } = rt;
  // Once earned, an unlock stays earned for this fan (see RuntimeState.remembered).
  useEffect(() => {
    if (!editor && hasLock && lock.unlocked) rememberUnlock(block.id);
  }, [editor, hasLock, lock.unlocked, rememberUnlock, block.id]);
  if (!def) return null;

  if (hiddenUntilUnlocked && !editor) return null;

  const renderList = (col: number) => (
    <BlockList blocks={block.children?.[col] ?? []} listRef={{ parentId: block.id, col }} />
  );
  let content = <def.Render block={block} lock={lock} renderList={renderList} />;

  // Blocks that don't draw their own locked look: fade them and show the timer on top.
  if (!lock.unlocked && (!def.handlesLock || hiddenUntilUnlocked)) {
    content = (
      <div className="relative">
        <div className={`pointer-events-none select-none ${hiddenUntilUnlocked ? "opacity-25" : "opacity-40 blur-[1px]"}`} aria-hidden>
          {content}
        </div>
        <LockChip label={block.unlock?.lockedLabel} remaining={lock.remaining} hidden={hiddenUntilUnlocked} />
      </div>
    );
  }

  const wrapped = (
    <div
      id={`fb-${block.id}`}
      className={`${styleClasses(block.style, editor)} ${!editor && lock.unlocked && block.unlock?.when.length ? "fb-unlock-in" : ""}`}
    >
      {content}
    </div>
  );
  return shell.Item ? (
    <shell.Item block={block} listRef={listRef} index={index}>
      {wrapped}
    </shell.Item>
  ) : (
    wrapped
  );
}

function LockChip({ label, remaining, hidden }: { label?: string; remaining: number | null; hidden: boolean }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center p-2">
      <span className="inline-flex items-center gap-2 rounded-full bg-[var(--fb-text)] px-3 py-1.5 text-sm font-medium text-[var(--fb-bg)] shadow">
        <Lock className="size-3.5" aria-hidden />
        {hidden ? "Appears when unlocked" : label || "Locked"}
        {remaining !== null && remaining > 0 && <span className="tabular-nums opacity-80">{formatSeconds(remaining)}</span>}
      </span>
    </div>
  );
}
