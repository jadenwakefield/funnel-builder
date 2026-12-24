"use client";

// The right-hand panel. With a block selected: Content / Style / Unlock tabs,
// built from each block's field list. With nothing selected: page and theme.

import { addressProblem, funnelUrl } from "@/lib/site";
import { ArrowDown, ArrowUp, ChevronRight, ImageUp, Loader2, Plus, Trash2 } from "lucide-react";
import { useRef, useState, type Dispatch, type ReactNode } from "react";
import { blockName, REGISTRY } from "@/blocks/registry";
import { items } from "@/blocks/shared";
import { toInput, withOffset } from "@/lib/moment";
import type { Field } from "@/blocks/types";
import { isPixelId, pixelIdFrom } from "@/lib/checks";
import { findTest, TESTABLE, type VersionKey } from "@/lib/abtest";
import { parseEmbed } from "@/lib/embeds";
import { allBlocks } from "@/lib/tree";
import type { Block, BlockStyle, Funnel, Step, Theme, Trigger, Unlock } from "@/lib/types";
import type { Action } from "./store";
import { contrastWarnings, LOOKS, textOn, themeFrom } from "./colour";
import { shrinkImage } from "./shrink";

const input =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

function Row({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-semibold text-zinc-700">{label}</span>
      {children}
      {help && <span className="block text-xs leading-snug text-zinc-500">{help}</span>}
    </label>
  );
}

function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1 text-sm text-zinc-800">
      <span>
        {label}
        {help && <span className="mt-0.5 block text-xs leading-snug text-zinc-500">{help}</span>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 shrink-0 accent-blue-600" />
    </label>
  );
}

function blockLabel(b: Block) {
  const def = REGISTRY[b.type];
  const summary = def.summary?.(b.props);
  return summary ? `${def.label}: ${summary.slice(0, 40)}` : def.label;
}

// ---------- photo field ----------------------------------------------------------
// Upload a photo (shrunk in the browser first), drop one on the box, or paste a link.

export function ImageField({ label, help, value, onChange }: { label: string; help?: string; value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    if (!file.type.startsWith("image/")) return setError("Photos only: JPG, PNG, WebP or GIF.");
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", await shrinkImage(file));
      const res = await fetch("/api/media", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !json?.url) throw new Error(json?.error ?? "Couldn't upload that photo. Try again.");
      onChange(json.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that photo. Try again.");
    } finally {
      setBusy(false);
      if (picker.current) picker.current.value = "";
    }
  }

  return (
    <div
      className="space-y-1.5"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void upload(f);
      }}
    >
      <span className="block text-xs font-semibold text-zinc-700">{label}</span>
      {value ? (
        <div className={`flex items-center gap-3 rounded-md border p-2 ${over ? "border-blue-500 bg-blue-50" : "border-zinc-200"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- any host the artist picks */}
          <img src={value} alt="" className="size-14 shrink-0 rounded bg-zinc-100 object-cover" />
          <div className="flex flex-1 flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => picker.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-60"
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ImageUp className="size-3.5" aria-hidden />}
              {busy ? "Uploading…" : "Replace"}
            </button>
            <button type="button" disabled={busy} onClick={() => onChange("")} className="rounded-md px-2 py-1.5 text-xs font-medium text-zinc-500 hover:text-red-600">
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => picker.current?.click()}
          className={`flex w-full flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed py-4 text-sm font-semibold transition ${
            over ? "border-blue-500 bg-blue-50 text-blue-700" : "border-zinc-300 text-zinc-700 hover:border-blue-400 hover:text-blue-700"
          } disabled:opacity-60`}
        >
          <span className="inline-flex items-center gap-2">
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImageUp className="size-4" aria-hidden />}
            {busy ? "Uploading…" : "Upload a photo"}
          </span>
          {!busy && <span className="text-xs font-normal text-zinc-500">or drop one here</span>}
        </button>
      )}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      {help && <p className="text-xs leading-snug text-zinc-500">{help}</p>}
      <details>
        <summary className="cursor-pointer text-xs text-zinc-500 hover:text-zinc-800">Or paste a link</summary>
        <input type="url" className={`${input} mt-1.5`} value={value} placeholder="https://..." onChange={(e) => onChange(e.target.value)} />
      </details>
    </div>
  );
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
  const tool = "rounded p-1.5 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="space-y-2">
      <span className="block text-xs font-semibold text-zinc-700">{field.label}</span>
      {rows.length > 0 && (
        <ol className="space-y-1.5">
          {rows.map((row, i) => {
            const name = field.itemSummary(row);
            const on = open === i;
            return (
              <li key={i} className={`rounded-lg border ${on ? "border-blue-300 bg-white" : "border-zinc-200 bg-zinc-50"}`}>
                <div className="flex items-center pr-1">
                  <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : i)} className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2.5 text-left text-sm font-medium">
                    <ChevronRight className={`size-4 shrink-0 text-zinc-400 transition-transform ${on ? "rotate-90" : ""}`} aria-hidden />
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
                  <div className="space-y-3 border-t border-zinc-100 px-3 pt-3 pb-4">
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
        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-300 py-2 text-sm font-semibold text-blue-600 hover:border-blue-400 hover:bg-blue-50"
      >
        <Plus className="size-4" aria-hidden /> Add a {field.itemLabel}
      </button>
      {field.help && <p className="text-xs leading-snug text-zinc-500">{field.help}</p>}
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
          <select className={input} value={String(v)} onChange={(e) => onChange(e.target.value)}>
            {field.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Row>
      );
    case "toggle":
      return <Toggle label={field.label} help={field.help} checked={value === undefined ? !!field.onIfUnset : v === true} onChange={onChange} />;
    case "colour":
      return (
        <Row label={field.label} help={field.help}>
          <input type="color" className="h-9 w-full cursor-pointer rounded-md border border-zinc-300" value={String(v) || "#000000"} onChange={(e) => onChange(e.target.value)} />
        </Row>
      );
    case "step":
      return (
        <Row label={field.label} help={field.help}>
          <select className={input} value={String(v)} onChange={(e) => onChange(e.target.value)}>
            <option value="">Pick a step…</option>
            {funnel.steps.map((s, i) => (
              <option key={s.id} value={s.id}>
                {i + 1}. {s.name}
              </option>
            ))}
          </select>
        </Row>
      );
    case "block": {
      const options = allBlocks(step.blocks).filter((b) => b.id !== self.id && (field.types.length === 0 || field.types.includes(b.type)));
      return (
        <Row label={field.label} help={options.length ? field.help : "There isn't one on this page yet. Add one first."}>
          <select className={input} value={String(v)} onChange={(e) => onChange(e.target.value)}>
            <option value="">Pick a block…</option>
            {options.map((b) => (
              <option key={b.id} value={b.id}>
                {blockLabel(b)}
              </option>
            ))}
          </select>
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
        <div role="group" aria-label="Version to edit" className="grid grid-cols-2 gap-1 rounded-md bg-blue-50 p-1">
          {(["a", "b"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={version === v}
              onClick={() => dispatch({ type: "showVersion", version: v })}
              className={`rounded px-2 py-1.5 text-sm ${version === v ? "bg-white font-semibold text-blue-800 shadow-sm" : "text-blue-900 hover:bg-blue-100"}`}
            >
              Version {v.toUpperCase()}
            </button>
          ))}
        </div>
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
  const button = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50";
  return (
    <section aria-label="A/B test" className="space-y-2.5 border-t border-zinc-200 pt-4">
      <h4 className="text-xs font-semibold text-zinc-700">A/B test</h4>
      {block.test ? (
        <>
          <p className="text-xs leading-relaxed text-zinc-600">Once published, half your fans see each version. The result is on your stats page. Changing either version starts the count again.</p>
          <div className="grid grid-cols-2 gap-2">
            {(["a", "b"] as const).map((v) => (
              <button key={v} type="button" className={button} onClick={() => dispatch({ type: "endTest", id: block.id, keep: v })}>
                Keep only {v.toUpperCase()}
              </button>
            ))}
          </div>
        </>
      ) : running ? (
        <p className="text-xs leading-relaxed text-zinc-600">
          {`A test is already on: ${blockName(running.block.type)}, on "${running.step.name}". End it there first, so you know what made the difference.`}
        </p>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-zinc-600">Not sure which words or picture work best? Show half your fans a second version and see which wins.</p>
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
    { value: "s", label: "Small" },
    { value: "m", label: "Medium" },
    { value: "l", label: "Large" },
  ];
  return (
    <div className="space-y-4">
      <Row label="Line up">
        <div className="grid grid-cols-2 gap-1 rounded-md bg-zinc-100 p-1">
          {(["left", "center"] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => set({ align: a })}
              className={`rounded px-2 py-1.5 text-sm ${s.align === a ? "bg-white font-semibold shadow-sm" : "text-zinc-600"}`}
            >
              {a === "left" ? "Left" : "Centre"}
            </button>
          ))}
        </div>
      </Row>
      <div className="grid grid-cols-2 gap-3">
        <Row label="Space above">
          <select className={input} value={s.spaceAbove} onChange={(e) => set({ spaceAbove: e.target.value as BlockStyle["spaceAbove"] })}>
            {spacing.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Space below">
          <select className={input} value={s.spaceBelow} onChange={(e) => set({ spaceBelow: e.target.value as BlockStyle["spaceBelow"] })}>
            {spacing.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Row>
      </div>
      <Row label="Width">
        <select className={input} value={s.width} onChange={(e) => set({ width: e.target.value as BlockStyle["width"] })}>
          <option value="narrow">Narrow</option>
          <option value="normal">Normal</option>
          <option value="full">Full</option>
        </select>
      </Row>
      <Row label="Text colour">
        <select className={input} value={s.textColour} onChange={(e) => set({ textColour: e.target.value as BlockStyle["textColour"] })}>
          <option value="text">Theme text</option>
          <option value="muted">Theme muted</option>
          <option value="accent">Theme accent</option>
        </select>
      </Row>
      <div className="border-t border-zinc-200 pt-3">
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
      <div className="space-y-3 text-sm text-zinc-600">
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
          className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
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
      <p className="text-xs font-semibold text-zinc-700">Unlocks when {unlock.when.length > 1 ? "all of these are true" : "this is true"}:</p>
      {unlock.when.map((t, i) => {
        const media = t.kind === "listened" ? others.find((b) => b.id === t.blockId) : undefined;
        const embed =
          media?.type === "music" ? parseEmbed(String(media.props.embed ?? "")) : media?.type === "video" ? parseEmbed(String(media.props.url ?? "")) : null;
        return (
          <div key={i} className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
            <div className="flex items-start gap-2">
              <select className={input} value={t.kind} onChange={(e) => updateTrigger(i, defaultTrigger(e.target.value as Trigger["kind"]))}>
                {TRIGGER_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
              <button type="button" aria-label="Remove this condition" onClick={() => removeTrigger(i)} className="rounded p-2 text-zinc-500 hover:bg-zinc-200">
                <Trash2 className="size-4" />
              </button>
            </div>
            {(t.kind === "listened" || t.kind === "clicked" || t.kind === "countdown_ended") && (
              <select className={input} value={t.blockId} onChange={(e) => updateTrigger(i, { ...t, blockId: e.target.value })}>
                <option value="">Pick a block…</option>
                {pick(t.kind === "listened" ? ["music", "video"] : t.kind === "clicked" ? ["button", "bar", "links", "shows", "offer"] : ["countdown"]).map((b) => (
                  <option key={b.id} value={b.id}>
                    {blockLabel(b)}
                  </option>
                ))}
              </select>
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
                <span className="text-sm text-zinc-600">seconds</span>
              </div>
            )}
            {t.kind === "listened" && (
              <p className="text-xs leading-snug text-zinc-500">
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
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700"
      >
        <Plus className="size-4" /> Add another condition
      </button>
      <div className="space-y-4 border-t border-zinc-200 pt-4">
        <Row label="While it's locked">
          <select className={input} value={unlock.whileLocked} onChange={(e) => set({ ...unlock, whileLocked: e.target.value as Unlock["whileLocked"] })}>
            <option value="show_locked">Show it, greyed out, with a timer</option>
            <option value="hide">Hide it until it unlocks</option>
          </select>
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

// ---------- page and theme (nothing selected) ---------------------------------

// The funnel's own address: jadenwakefield.com/{address}. Typed here, used only
// when "Use this address" is pressed, because a live funnel moves to the new
// link straight away (the old one stops working).
function AddressField({ slug, onChange }: { slug: string; onChange: (slug: string) => void }) {
  const [text, setText] = useState(slug);
  const [copied, setCopied] = useState(false);
  const clean = text.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const problem = clean === slug ? null : addressProblem(clean);
  const link = (s: string) => funnelUrl(s).replace(/^https?:\/\//, "");
  const copy = () => {
    const url = funnelUrl(slug);
    navigator.clipboard?.writeText(url.startsWith("/") ? location.origin + url : url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className="space-y-1.5">
      <label htmlFor="funnel-address" className="block text-xs font-semibold text-zinc-700">
        Funnel web address
      </label>
      <div className="flex gap-2">
        <input id="funnel-address" className={input} value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="none" spellCheck={false} />
        {clean !== slug && (
          <button
            type="button"
            disabled={!!problem}
            onClick={() => onChange(clean)}
            className="shrink-0 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-40"
          >
            Use this address
          </button>
        )}
      </div>
      {clean !== slug ? (
        problem ? (
          <p className="text-xs text-red-700" role="alert">{problem}</p>
        ) : (
          <p className="text-xs leading-snug text-zinc-600">
            New link: <strong>{link(clean)}</strong>. If this funnel is live, it moves to the new link as soon as you press the button, and the old link stops working.
          </p>
        )
      ) : (
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-500">
          <span>
            Link: <strong className="text-zinc-800">{link(slug)}</strong>
          </span>
          <button type="button" onClick={copy} className="font-semibold text-blue-700 hover:underline">
            {copied ? "Copied" : "Copy"}
          </button>
        </p>
      )}
    </div>
  );
}

function PagePanel({ funnel, step, dispatch }: { funnel: Funnel; step: Step; dispatch: Dispatch<Action> }) {
  const t = funnel.theme;
  const setTheme = (patch: Partial<Theme>) => dispatch({ type: "updateTheme", patch });
  const colours: { key: keyof Theme; label: string }[] = [
    { key: "background", label: "Background" },
    { key: "surface", label: "Panels" },
    { key: "text", label: "Text" },
    { key: "muted", label: "Muted text" },
    { key: "accent", label: "Accent (buttons)" },
    { key: "accentText", label: "Button text" },
  ];
  const isFirst = funnel.steps[0]?.id === step.id;
  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <h3 className="text-sm font-bold text-zinc-900">This page</h3>
        <Row label="Page name">
          <input className={input} value={step.name} onChange={(e) => dispatch({ type: "updateStep", stepId: step.id, patch: { name: e.target.value } })} />
        </Row>
        <Row label="Web address" help={`${funnelUrl(funnel.slug).replace(/^https?:\/\//, "")}${isFirst ? " (the first page uses the funnel's address)" : `/${step.slug}`}`}>
          <input className={input} value={step.slug} onChange={(e) => dispatch({ type: "updateStep", stepId: step.id, patch: { slug: e.target.value } })} />
        </Row>
      </section>
      <section className="space-y-4 border-t border-zinc-200 pt-5">
        <h3 className="text-sm font-bold text-zinc-900">Funnel</h3>
        <AddressField key={funnel.slug} slug={funnel.slug} onChange={(slug) => dispatch({ type: "updateFunnel", patch: { slug } })} />
      </section>
      <section className="space-y-4 border-t border-zinc-200 pt-5">
        <div>
          <h3 className="text-sm font-bold text-zinc-900">When the link is shared</h3>
          <p className="mt-1 text-xs leading-snug text-zinc-500">
            What shows in WhatsApp, Messages, Instagram and Facebook. Leave a box empty to use the Hero on the first page. Changes show after you publish.
          </p>
        </div>
        <Row label="Title">
          <input
            className={input}
            value={funnel.theme.shareTitle ?? ""}
            maxLength={90}
            onChange={(e) => dispatch({ type: "updateTheme", patch: { shareTitle: e.target.value } })}
          />
        </Row>
        <Row label="Short description">
          <textarea
            className={`${input} min-h-16`}
            value={funnel.theme.shareText ?? ""}
            maxLength={200}
            onChange={(e) => dispatch({ type: "updateTheme", patch: { shareText: e.target.value } })}
          />
        </Row>
        <ImageField
          label="Picture"
          help="A wide photo (about 1200 × 630) looks best."
          value={funnel.theme.shareImage ?? ""}
          onChange={(v) => dispatch({ type: "updateTheme", patch: { shareImage: v } })}
        />
      </section>
      <section className="space-y-4 border-t border-zinc-200 pt-5">
        <div>
          <h3 className="text-sm font-bold text-zinc-900">Facebook and Instagram ads</h3>
          <p className="mt-1 text-xs leading-snug text-zinc-500">
            Running ads? Add your Meta Pixel and Meta sees which ads bring visits (PageView) and sign-ups (Lead).
          </p>
        </div>
        <Row label="Meta Pixel ID (optional)" help="Paste the number, or the whole code from Meta. If you use it, say so in your privacy policy.">
          <input
            className={input}
            value={funnel.theme.pixelId ?? ""}
            onChange={(e) => dispatch({ type: "updateTheme", patch: { pixelId: pixelIdFrom(e.target.value) } })}
            aria-invalid={!!funnel.theme.pixelId && !isPixelId(funnel.theme.pixelId)}
          />
          {!!funnel.theme.pixelId && !isPixelId(funnel.theme.pixelId) && <span className="block text-xs text-red-700">It&apos;s a number, 5 to 20 digits.</span>}
        </Row>
      </section>
      <section className="space-y-4 border-t border-zinc-200 pt-5">
        <h3 className="text-sm font-bold text-zinc-900">Look (every page in this funnel)</h3>
        <div>
          <span className="block text-xs font-semibold text-zinc-700">Start from a look</span>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {LOOKS.map((l) => {
              const on = t.background.toLowerCase() === l.background && t.accent.toLowerCase() === l.accent;
              return (
                <button
                  key={l.name}
                  type="button"
                  onClick={() => setTheme(themeFrom(l.background, l.accent))}
                  aria-pressed={on}
                  className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[11px] font-medium text-zinc-700 ${
                    on ? "border-blue-500 ring-2 ring-blue-500/20" : "border-zinc-200 hover:border-zinc-400"
                  }`}
                >
                  <span className="flex h-8 w-full items-center justify-center rounded-md border border-black/5" style={{ background: l.background }}>
                    <span className="h-3 w-6 rounded-full" style={{ background: l.accent }} />
                  </span>
                  {l.name}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Row label="Brand colour" help="Buttons, progress bar and glow.">
            <input
              type="color"
              className="h-9 w-full cursor-pointer rounded-md border border-zinc-300"
              value={t.accent}
              onChange={(e) => setTheme({ accent: e.target.value, accentText: textOn(e.target.value) })}
            />
          </Row>
          <Row label="Background" help="Text colours follow it.">
            <input
              type="color"
              className="h-9 w-full cursor-pointer rounded-md border border-zinc-300"
              value={t.background}
              onChange={(e) => setTheme(themeFrom(e.target.value, t.accent))}
            />
          </Row>
        </div>
        {contrastWarnings(t).map((w) => (
          <div key={w.message} role="alert" className="flex items-start gap-3 rounded-md bg-amber-50 px-3 py-2.5 text-xs leading-snug text-amber-900">
            <span className="flex-1">{w.message}</span>
            <button type="button" onClick={() => setTheme(w.fix)} className="shrink-0 font-semibold underline underline-offset-2">
              Fix it
            </button>
          </div>
        ))}
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-zinc-600 hover:text-zinc-900">Fine-tune each colour</summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {colours.map((c) => (
              <Row key={c.key} label={c.label}>
                <input type="color" className="h-9 w-full cursor-pointer rounded-md border border-zinc-300" value={String(t[c.key])} onChange={(e) => setTheme({ [c.key]: e.target.value })} />
              </Row>
            ))}
          </div>
        </details>
        <Row label="Corners">
          <select className={input} value={t.radius} onChange={(e) => setTheme({ radius: e.target.value as Theme["radius"] })}>
            <option value="none">Square</option>
            <option value="s">Slightly round</option>
            <option value="m">Round</option>
            <option value="l">Very round</option>
          </select>
        </Row>
        <div className="grid grid-cols-2 gap-3">
          <Row label="Heading font">
            <select className={input} value={t.headingFont} onChange={(e) => setTheme({ headingFont: e.target.value as Theme["headingFont"] })}>
              <option value="sans">Clean</option>
              <option value="serif">Classic</option>
              <option value="mono">Typewriter</option>
            </select>
          </Row>
          <Row label="Body font">
            <select className={input} value={t.bodyFont} onChange={(e) => setTheme({ bodyFont: e.target.value as Theme["bodyFont"] })}>
              <option value="sans">Clean</option>
              <option value="serif">Classic</option>
              <option value="mono">Typewriter</option>
            </select>
          </Row>
        </div>
      </section>
    </div>
  );
}

// ---------- panel -------------------------------------------------------------

type Tab = "content" | "style" | "unlock";

export function Settings({ funnel, step, block, version, dispatch }: { funnel: Funnel; step: Step; block: Block | null; version: VersionKey; dispatch: Dispatch<Action> }) {
  const [tab, setTab] = useState<Tab>("content");
  if (!block) return <PagePanel funnel={funnel} step={step} dispatch={dispatch} />;
  const def = REGISTRY[block.type];
  const Icon = def.icon;
  const tabs: { id: Tab; label: string }[] = [
    { id: "content", label: "Content" },
    { id: "style", label: "Style" },
    { id: "unlock", label: block.unlock?.when.length ? "Unlock ●" : "Unlock" },
  ];
  return (
    <div>
      <div className="mb-4 flex items-center gap-2">
        <Icon className="size-4 text-zinc-500" />
        <h3 className="text-sm font-bold text-zinc-900">{def.label}</h3>
      </div>
      <div className="mb-5 grid grid-cols-3 gap-1 rounded-md bg-zinc-100 p-1" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded px-2 py-1.5 text-sm ${tab === t.id ? "bg-white font-semibold text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "content" && <ContentTab block={block} funnel={funnel} step={step} version={version} dispatch={dispatch} />}
      {tab === "style" && <StyleTab block={block} dispatch={dispatch} />}
      {tab === "unlock" && <UnlockTab block={block} step={step} dispatch={dispatch} />}
    </div>
  );
}
