"use client";

// Everything about the chosen block: Content, Style and Unlock, built from each
// block's field list.

import { AlignCenter, AlignLeft, ArrowDown, ArrowUp, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useState, type Dispatch } from "react";
import { blockName, REGISTRY } from "@/blocks/registry";
import { items } from "@/blocks/shared";
import { toInput, withOffset } from "@/lib/moment";
import type { Field } from "@/blocks/types";
import { findTest, TESTABLE, type VersionKey } from "@/lib/abtest";
import { parseEmbed } from "@/lib/embeds";
import { allBlocks } from "@/lib/tree";
import type { Block, BlockStyle, Funnel, Step, Trigger, Unlock } from "@/lib/types";
import type { Action } from "./store";
import { ImageField } from "./ImageField";
import { Choice, ColourInput, input, Row, Select, Toggle } from "./fields";
import { OwnPicker } from "./OwnPicker";
import { WordsField } from "./WordsField";

function blockLabel(b: Block) {
  const def = REGISTRY[b.type];
  const summary = def.summary?.(b.props);
  return summary ? `${def.label}: ${summary.slice(0, 40)}` : def.label;
}

// ---------- list field -----------------------------------------------------------
// Rows the artist adds, opens, moves and removes. One is open at a time.

function ListInput({ field, value, onChange, funnel, step, self }: {
  field: Extract<Field, { kind: "list" }>;
  value: unknown;
  onChange: (v: unknown) => void;
  funnel: Funnel;
  step: Step;
  self: Block;
}) {
  const rows = items(value);
  const [open, setOpen] = useState<number | null>(rows.length === 1 ? 0 : null);
  const swap = (i: number, j: number) => {
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
    setOpen(open === i ? j : open === j ? i : open);
  };
  const tool = "rounded p-1.5 text-muted-foreground hover:bg-accent disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="space-y-2">
      <span className="block text-[0.8125rem] font-medium text-foreground/90">{field.label}</span>
      {rows.length > 0 && (
        <ol className="space-y-1.5">
          {rows.map((row, i) => {
            const name = field.itemSummary(row);
            const on = open === i;
            return (
              <li key={i} className={`rounded-lg border ${on ? "border-foreground/60 bg-card" : "border-border bg-secondary/50"}`}>
                <div className="flex items-center pr-1">
                  <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : i)} className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2.5 text-left text-sm font-medium">
                    <ChevronRight className={`size-4 shrink-0 text-muted-foreground transition-transform ${on ? "rotate-90" : ""}`} aria-hidden />
                    <span className="truncate">{name}</span>
                  </button>
                  <button type="button" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => swap(i, i - 1)} className={tool}>
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button type="button" aria-label={`Move ${name} down`} disabled={i === rows.length - 1} onClick={() => swap(i, i + 1)} className={tool}>
                    <ArrowDown className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    onClick={() => {
                      onChange(rows.filter((_, j) => j !== i));
                      setOpen(null);
                    }}
                    className={tool}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                {on && (
                  <div className="space-y-3 border-t px-3 pt-3 pb-4">
                    {field.fields.map((f) => (
                      <FieldInput
                        key={f.key}
                        field={f}
                        value={row[f.key]}
                        funnel={funnel}
                        step={step}
                        self={self}
                        onChange={(v) => onChange(rows.map((r, j) => (j === i ? { ...r, [f.key]: v } : r)))}
                      />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <button
        type="button"
        onClick={() => {
          onChange([...rows, field.newItem()]);
          setOpen(rows.length);
        }}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-input py-2 text-sm font-semibold text-foreground hover:border-foreground/40 hover:bg-accent/50"
      >
        <Plus className="size-4" aria-hidden /> Add a {field.itemLabel}
      </button>
      {field.help && <p className="text-xs leading-snug text-muted-foreground">{field.help}</p>}
    </div>
  );
}

// ---------- one field ------------------------------------------------------------

function FieldInput({ field, value, onChange, funnel, step, self }: {
  field: Field;
  value: unknown;
  onChange: (v: unknown) => void;
  funnel: Funnel;
  step: Step;
  self: Block;
}) {
  const v = value ?? "";
  switch (field.kind) {
    case "text":
    case "url":
      return (
        <Row label={field.label} help={field.help}>
          <input type={field.kind === "url" ? "url" : "text"} className={input} value={String(v)} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
        </Row>
      );
    case "image":
      return <ImageField label={field.label} help={field.help} value={String(v)} onChange={onChange} />;
    case "date":
      return (
        <Row label={field.label} help={field.help}>
          <input type="date" className={input} value={String(v)} onChange={(e) => onChange(e.target.value)} />
        </Row>
      );
    case "list":
      return <ListInput field={field} value={value} onChange={onChange} funnel={funnel} step={step} self={self} />;
    case "datetime":
      return (
        <Row label={field.label} help={field.help}>
          <input type="datetime-local" className={input} value={toInput(String(v))} onChange={(e) => onChange(withOffset(e.target.value))} />
        </Row>
      );
    case "textarea":
      if (field.styled) return <WordsField label={field.label} value={String(v)} rows={field.rows ?? 3} onChange={onChange} />;
      return (
        <Row label={field.label} help={field.help}>
          <textarea className={input} rows={field.rows ?? 3} value={String(v)} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
        </Row>
      );
    case "number":
      return (
        <Row label={field.label} help={field.help}>
          <input
            type="number"
            className={input}
            min={field.min}
            max={field.max}
            step={field.step}
            value={typeof v === "number" ? v : ""}
            onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
          />
        </Row>
      );
    case "select":
      return (
        <Row label={field.label} help={field.help}>
          <Select value={String(v)} onChange={(e) => onChange(e.target.value)}>
            {field.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Row>
      );
    case "toggle":
      return <Toggle label={field.label} help={field.help} checked={value === undefined ? !!field.onIfUnset : v === true} onChange={onChange} />;
    case "colour":
      return (
        <Row label={field.label} help={field.help}>
          <ColourInput value={String(v) || "#000000"} onChange={onChange} />
        </Row>
      );
    case "own":
      return (
        <Row label={field.label} help={field.help}>
          <OwnPicker what={field.what} value={String(v)} onChange={onChange} className={input} />
        </Row>
      );
    case "step":
      return (
        <Row label={field.label} help={field.help}>
          <Select value={String(v)} onChange={(e) => onChange(e.target.value)}>
            <option value="">Pick a page…</option>
            {funnel.steps.map((s, i) => (
              <option key={s.id} value={s.id}>
                {i + 1}. {s.name}
              </option>
            ))}
          </Select>
        </Row>
      );
    case "block": {
      const options = allBlocks(step.blocks).filter((b) => b.id !== self.id && (field.types.length === 0 || field.types.includes(b.type)));
      return (
        <Row label={field.label} help={options.length ? field.help : "There isn't one on this page yet. Add one first."}>
          <Select value={String(v)} onChange={(e) => onChange(e.target.value)}>
            <option value="">Pick a block…</option>
            {options.map((b) => (
              <option key={b.id} value={b.id}>
                {blockLabel(b)}
              </option>
            ))}
          </Select>
        </Row>
      );
    }
  }
}

// ---------- tabs ------------------------------------------------------------------

function ContentTab({ block: real, funnel, step, version, dispatch }: { block: Block; funnel: Funnel; step: Step; version: VersionKey; dispatch: Dispatch<Action> }) {
  const def = REGISTRY[real.type];
  const block = real.test && version === "b" ? { ...real, props: real.test.props } : real;
  return (
    <div className="space-y-4">
      {real.test && (
        <Choice
          label="Version to edit"
          value={version}
          onChange={(v) => dispatch({ type: "showVersion", version: v })}
          options={[
            { value: "a", label: "Version A" },
            { value: "b", label: "Version B" },
          ]}
        />
      )}
      {def.fields
        .filter((f) => !f.showIf || f.showIf(block.props))
        .map((f) => (
          <FieldInput
            key={`${version}:${f.key}`}
            field={f}
            value={block.props[f.key]}
            funnel={funnel}
            step={step}
            self={block}
            onChange={(value) => dispatch({ type: "updateProps", id: block.id, patch: { [f.key]: value } })}
          />
        ))}
      <TestBox block={real} funnel={funnel} dispatch={dispatch} />
    </div>
  );
}

// A/B test: start one on this block, or end it and keep a version.
function TestBox({ block, funnel, dispatch }: { block: Block; funnel: Funnel; dispatch: Dispatch<Action> }) {
  if (!TESTABLE.has(block.type)) return null;
  const running = findTest(funnel);
  const button = "rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold text-foreground hover:bg-accent/50";
  return (
    <section aria-label="A/B test" className="space-y-2.5 border-t pt-4">
      <h4 className="text-[0.8125rem] font-medium text-foreground/90">A/B test</h4>
      {block.test ? (
        <>
          <p className="text-xs leading-relaxed text-muted-foreground">Once published, half your fans see each version. The result is on your stats page. Changing either version starts the count again.</p>
          <div className="grid grid-cols-2 gap-2">
            {(["a", "b"] as const).map((v) => (
              <button key={v} type="button" className={button} onClick={() => dispatch({ type: "endTest", id: block.id, keep: v })}>
                Keep only {v.toUpperCase()}
              </button>
            ))}
          </div>
        </>
      ) : running ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {`A test is already on: ${blockName(running.block.type)}, on "${running.step.name}". End it there first, so you know what made the difference.`}
        </p>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-muted-foreground">Not sure which words or picture work best? Show half your fans a second version and see which wins.</p>
          <button type="button" className={`${button} w-full`} onClick={() => dispatch({ type: "startTest", id: block.id })}>
            Test a second version
          </button>
        </>
      )}
    </section>
  );
}

function StyleTab({ block, dispatch }: { block: Block; dispatch: Dispatch<Action> }) {
  const s = block.style;
  const set = (patch: Partial<BlockStyle>) => dispatch({ type: "updateStyle", id: block.id, patch });
  const spacing = [
    { value: "none", label: "None" },
    { value: "s", label: "S" },
    { value: "m", label: "M" },
    { value: "l", label: "L" },
  ] as const;
  return (
    <div className="space-y-5">
      <Choice
        label="Line up"
        value={s.align}
        onChange={(align) => set({ align })}
        options={[
          { value: "left", label: "Left", icon: AlignLeft },
          { value: "center", label: "Centre", icon: AlignCenter },
        ]}
      />
      <Choice
        label="Width"
        value={s.width}
        onChange={(width) => set({ width })}
        options={[
          { value: "narrow", label: "Narrow" },
          { value: "normal", label: "Normal" },
          { value: "full", label: "Full" },
        ]}
      />
      <Choice label="Space above" value={s.spaceAbove} onChange={(spaceAbove) => set({ spaceAbove })} options={spacing} />
      <Choice label="Space below" value={s.spaceBelow} onChange={(spaceBelow) => set({ spaceBelow })} options={spacing} />
      <Choice
        label="Text colour"
        value={s.textColour}
        onChange={(textColour) => set({ textColour })}
        options={[
          { value: "text", label: "Normal" },
          { value: "muted", label: "Quiet" },
          { value: "accent", label: "Brand" },
        ]}
      />
      <div className="space-y-1 border-t pt-4">
        <Toggle label="Hide on phones" checked={s.hideOnPhone} onChange={(v) => set({ hideOnPhone: v })} />
        <Toggle label="Hide on bigger screens" checked={s.hideOnDesktop} onChange={(v) => set({ hideOnDesktop: v })} />
      </div>
    </div>
  );
}

const TRIGGER_KINDS: { value: Trigger["kind"]; label: string }[] = [
  { value: "listened", label: "A song or video has played for…" },
  { value: "time_on_page", label: "They've been on the page for…" },
  { value: "joined", label: "They've filled in an email form" },
  { value: "clicked", label: "They've pressed a button" },
  { value: "countdown_ended", label: "A countdown has finished" },
];

function defaultTrigger(kind: Trigger["kind"]): Trigger {
  switch (kind) {
    case "listened":
      return { kind, blockId: "", seconds: 30 };
    case "time_on_page":
      return { kind, seconds: 10 };
    case "joined":
      return { kind };
    case "clicked":
    case "countdown_ended":
      return { kind, blockId: "" };
  }
}

function UnlockTab({ block, step, dispatch }: { block: Block; step: Step; dispatch: Dispatch<Action> }) {
  const unlock = block.unlock;
  const set = (next: Unlock | undefined) => dispatch({ type: "setUnlock", id: block.id, unlock: next });
  const others = allBlocks(step.blocks).filter((b) => b.id !== block.id);
  const pick = (types: Block["type"][]) => others.filter((b) => types.includes(b.type));

  if (!unlock || unlock.when.length === 0) {
    return (
      <div className="space-y-3 text-sm text-muted-foreground">
        <p>Make this block wait until something happens. For example, a button that becomes clickable after 30 seconds of the song.</p>
        <button
          type="button"
          onClick={() =>
            set({
              when: [{ kind: "listened", blockId: pick(["music", "video"])[0]?.id ?? "", seconds: 30 }],
              whileLocked: block.type === "button" ? "show_locked" : "hide",
              lockedLabel: block.type === "button" ? "Keep listening to unlock" : "",
            })
          }
          className="inline-flex items-center gap-2 rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background hover:bg-foreground/90"
        >
          <Plus className="size-4" /> Lock this block
        </button>
      </div>
    );
  }

  const updateTrigger = (i: number, t: Trigger) => set({ ...unlock, when: unlock.when.map((x, j) => (j === i ? t : x)) });
  const removeTrigger = (i: number) => {
    const when = unlock.when.filter((_, j) => j !== i);
    set(when.length ? { ...unlock, when } : undefined);
  };

  return (
    <div className="space-y-4">
      <p className="text-[0.8125rem] font-medium text-foreground/90">Unlocks when {unlock.when.length > 1 ? "all of these are true" : "this is true"}:</p>
      {unlock.when.map((t, i) => {
        const media = t.kind === "listened" ? others.find((b) => b.id === t.blockId) : undefined;
        const embed =
          media?.type === "music" ? parseEmbed(String(media.props.embed ?? "")) : media?.type === "video" ? parseEmbed(String(media.props.url ?? "")) : null;
        return (
          <div key={i} className="space-y-2 rounded-lg border bg-secondary/50 p-3">
            <div className="flex items-start gap-2">
              <Select value={t.kind} onChange={(e) => updateTrigger(i, defaultTrigger(e.target.value as Trigger["kind"]))}>
                {TRIGGER_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </Select>
              <button type="button" aria-label="Remove this condition" onClick={() => removeTrigger(i)} className="rounded p-2 text-muted-foreground hover:bg-accent">
                <Trash2 className="size-4" />
              </button>
            </div>
            {(t.kind === "listened" || t.kind === "clicked" || t.kind === "countdown_ended") && (
              <Select value={t.blockId} onChange={(e) => updateTrigger(i, { ...t, blockId: e.target.value })}>
                <option value="">Pick a block…</option>
                {pick(t.kind === "listened" ? ["music", "video"] : t.kind === "clicked" ? ["button", "bar", "links", "shows", "offer"] : ["countdown"]).map((b) => (
                  <option key={b.id} value={b.id}>
                    {blockLabel(b)}
                  </option>
                ))}
              </Select>
            )}
            {(t.kind === "listened" || t.kind === "time_on_page") && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={3600}
                  className={`${input} w-24`}
                  value={t.seconds}
                  onChange={(e) => updateTrigger(i, { ...t, seconds: Math.max(1, Number(e.target.value) || 1) })}
                />
                <span className="text-sm text-muted-foreground">seconds</span>
              </div>
            )}
            {t.kind === "listened" && (
              <p className="text-xs leading-snug text-muted-foreground">
                {embed && (embed.provider === "audio" || embed.provider === "mp4" || embed.provider === "youtube")
                  ? "Counts real playing time. Pausing stops it and skipping ahead doesn't count."
                  : embed && !embed.exactTiming
                    ? "This service doesn't share playing time, so the timer starts when they first tap the player."
                    : "Exact playing time for Spotify, SoundCloud and Vimeo comes in the next version. For now the timer starts when they first tap the player."}
              </p>
            )}
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => set({ ...unlock, when: [...unlock.when, defaultTrigger("time_on_page")] })}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground hover:text-foreground/80"
      >
        <Plus className="size-4" /> Add another condition
      </button>
      <div className="space-y-4 border-t pt-4">
        <Row label="While it's locked">
          <Select value={unlock.whileLocked} onChange={(e) => set({ ...unlock, whileLocked: e.target.value as Unlock["whileLocked"] })}>
            <option value="show_locked">Show it, greyed out, with a timer</option>
            <option value="hide">Hide it until it unlocks</option>
          </Select>
        </Row>
        {unlock.whileLocked === "show_locked" && (
          <Row label="Locked message (optional)" help="Shown on the block while it waits, e.g. “Keep listening to unlock”.">
            <input className={input} value={unlock.lockedLabel} onChange={(e) => set({ ...unlock, lockedLabel: e.target.value })} />
          </Row>
        )}
      </div>
    </div>
  );
}

// ---------- panel -------------------------------------------------------------

type Tab = "content" | "style" | "unlock";

export function BlockSettings({ funnel, step, block, version, dispatch }: { funnel: Funnel; step: Step; block: Block; version: VersionKey; dispatch: Dispatch<Action> }) {
  const [tab, setTab] = useState<Tab>("content");
  return (
    <div className="space-y-5">
      <Choice
        tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: "content", label: "Content" },
          { value: "style", label: "Style" },
          { value: "unlock", label: "Unlock", mark: !!block.unlock?.when.length },
        ]}
      />
      {tab === "content" && <ContentTab block={block} funnel={funnel} step={step} version={version} dispatch={dispatch} />}
      {tab === "style" && <StyleTab block={block} dispatch={dispatch} />}
      {tab === "unlock" && <UnlockTab block={block} step={step} dispatch={dispatch} />}
    </div>
  );
}
