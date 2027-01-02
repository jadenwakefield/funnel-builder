"use client";

import { Check, Search, X } from "lucide-react";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { WhoPicker } from "@/app/(app)/surveys/WhoPicker";
import { Face } from "@/components/shell/face";
import { called, EVERYONE, modeOf, num, title, type Mode, type Reader, type To } from "@/lib/mail/to";
import type { Asked } from "@/lib/surveys/who";

// Who an email goes to, as the first thing on the page: everyone, some people (by
// country, or by what they said in a survey), or people picked by name. A city is
// only ever a way to narrow a country down, because most fans never give one.

export function ToPicker({ to, readers, asked, count, onChange, input }: { to: To; readers: Reader[]; asked: Asked[]; count: number | null; onChange: (to: To) => void; input: string }) {
  const [mode, setMode] = useState<Mode>(modeOf(to));
  const go = (m: Mode) => {
    setMode(m);
    if (m === "all") onChange(EVERYONE);
    if (m === "some" && to.fans.length) onChange(EVERYONE);
    if (m === "people" && modeOf(to) === "some") onChange(EVERYONE);
  };
  const tabs: [Mode, string][] = [["all", "Everyone"], ["some", "Some people"], ["people", "Pick by name"]];
  return (
    <fieldset className="space-y-4" data-to={mode}>
      <legend className="sr-only">Who it goes to</legend>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <span aria-hidden className="text-sm text-muted-foreground">
            To
          </span>
          <div role="group" aria-label="Who it goes to" className="flex gap-1 rounded-full bg-foreground/[0.05] p-1">
            {tabs.map(([m, label]) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => go(m)} className="h-8 rounded-full px-4 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-foreground aria-pressed:text-background">
                {label}
              </button>
            ))}
          </div>
        </div>
        <p role="status" className="text-sm text-muted-foreground tabular-nums">
          {count == null ? "Counting…" : mode === "people" && !to.fans.length ? "Nobody yet" : `${num(count)} ${count === 1 ? "person" : "people"}`}
        </p>
      </div>
      {mode === "some" && <Some to={to} readers={readers} asked={asked} onChange={onChange} input={input} />}
      {mode === "people" && <People to={to} readers={readers} onChange={onChange} />}
    </fieldset>
  );
}

const chip = "inline-flex h-9 items-center gap-2 rounded-full border border-input px-3.5 text-[0.8125rem] font-medium transition-colors hover:border-foreground/40 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background";

function Some({ to, readers, asked, onChange, input }: { to: To; readers: Reader[]; asked: Asked[]; onChange: (to: To) => void; input: string }) {
  const [all, setAll] = useState(false);
  const places = useMemo(() => group(readers, (r) => r.code, (r) => r.country ?? ""), [readers]);
  const towns = useMemo(() => group(readers.filter((r) => !to.countries.length || (r.code && to.countries.includes(r.code))), (r) => r.city || null, (r) => title(r.city)), [readers, to.countries]);
  const shown = all ? places : places.filter((p, i) => i < 8 || to.countries.includes(p.key));
  const unknown = readers.filter((r) => !r.code).length;
  return (
    <div className="space-y-5 rounded-2xl bg-foreground/[0.03] p-4">
      {places.length > 0 && (
        <div>
          <p className="text-[0.8125rem] font-medium">Country</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {shown.map((p) => {
              const on = to.countries.includes(p.key);
              return (
                <button key={p.key} type="button" aria-pressed={on} onClick={() => onChange({ ...to, city: "", countries: on ? to.countries.filter((c) => c !== p.key) : [...to.countries, p.key] })} className={chip}>
                  {p.name} <span className="tabular-nums opacity-60">{num(p.n)}</span>
                </button>
              );
            })}
            {places.length > shown.length && (
              <button type="button" onClick={() => setAll(true)} className="h-9 rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground hover:text-foreground">
                {places.length - shown.length} more
              </button>
            )}
          </div>
          {unknown > 0 && to.countries.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{num(unknown)} on your list haven&apos;t said where they are, so they won&apos;t get this one.</p>}
        </div>
      )}
      {(to.countries.length > 0 || to.city) && towns.length > 0 && (
        <label className="block text-[0.8125rem] font-medium">
          Only one city (optional)
          <select value={to.city} onChange={(e) => onChange({ ...to, city: e.target.value })} className={input}>
            <option value="">Any city</option>
            {to.city && !towns.some((t) => t.key === to.city) && <option value={to.city}>{title(to.city)} (0)</option>}
            {towns.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name} ({num(t.n)})
              </option>
            ))}
          </select>
        </label>
      )}
      <WhoPicker surveys={asked} value={to.who} onChange={(who) => onChange({ ...to, who })} className={input} label="What they told you" none="Any answer" />
      {!places.length && !asked.some((s) => s.questions.length) && <p className="text-sm text-muted-foreground">Once fans pick a country on your form or answer a survey, you can choose by that here.</p>}
    </div>
  );
}

function People({ to, readers, onChange }: { to: To; readers: Reader[]; onChange: (to: To) => void }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const words = useDeferredValue(q).trim().toLowerCase();
  const picked = to.fans.flatMap((id) => readers.find((r) => r.id === id) ?? []);
  const hits = useMemo(() => {
    const rank = (r: Reader) => ((r.name ?? "").toLowerCase().startsWith(words) ? 0 : r.email.startsWith(words) ? 1 : 2);
    return readers.filter((r) => !words || `${r.name ?? ""} ${r.email}`.toLowerCase().includes(words)).sort((a, b) => (words ? rank(a) - rank(b) : 0)).slice(0, 6);
  }, [readers, words]);
  const flip = (r: Reader) => {
    const on = to.fans.includes(r.id);
    if (!on && to.fans.length >= 200) return;
    onChange({ ...EVERYONE, fans: on ? to.fans.filter((id) => id !== r.id) : [...to.fans, r.id] });
    if (!on) setQ("");
    box.current?.focus();
  };
  const here = Math.min(at, hits.length - 1);
  return (
    <div className="overflow-hidden rounded-2xl bg-foreground/[0.03]">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <Search className="ml-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
        {picked.map((r) => (
          <span key={r.id} className="inline-flex h-8 items-center gap-2 rounded-full bg-foreground/10 pr-1 pl-1 text-[0.8125rem] font-medium">
            <Face name={called(r)} size="size-6 text-[0.625rem]" />
            {called(r)}
            <button type="button" onClick={() => flip(r)} aria-label={`Take ${called(r)} off`} className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground">
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <input
          ref={box}
          value={q}
          role="combobox"
          aria-expanded
          aria-controls="to-hits"
          aria-activedescendant={hits[here] ? `to-${hits[here].id}` : undefined}
          aria-label="Search for a fan by name or email"
          autoComplete="off"
          spellCheck={false}
          placeholder={picked.length ? "Add someone else" : "Type a name or an email"}
          onChange={(e) => {
            setQ(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setAt(Math.min(here + 1, hits.length - 1));
            else if (e.key === "ArrowUp") setAt(Math.max(0, here - 1));
            else if (e.key === "Enter" && hits[here]) flip(hits[here]);
            else if (e.key === "Backspace" && !q && picked.length) return flip(picked.at(-1)!);
            else return;
            e.preventDefault();
          }}
          className="h-8 min-w-48 flex-1 bg-transparent px-1 text-base outline-none sm:text-sm"
        />
      </div>
      <ul id="to-hits" role="listbox" aria-label="Fans" aria-multiselectable className="border-t border-foreground/[0.06] p-1.5">
        {hits.map((r, i) => (
          <li
            key={r.id}
            id={`to-${r.id}`}
            role="option"
            aria-selected={to.fans.includes(r.id)}
            onPointerMove={() => setAt(i)}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => flip(r)}
            className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-sm ${i === here ? "bg-foreground/[0.06]" : ""}`}
          >
            <Face name={called(r)} size="size-8 text-[0.6875rem]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{called(r)}</span>
              <span className="block truncate text-[0.8125rem] text-muted-foreground">{r.email}</span>
            </span>
            {to.fans.includes(r.id) ? <Check className="size-4" aria-hidden /> : <span className="text-[0.8125rem] text-muted-foreground">{r.country}</span>}
          </li>
        ))}
        {!hits.length && <li className="px-3 py-4 text-center text-sm text-muted-foreground">Nobody on your list matches that.</li>}
      </ul>
    </div>
  );
}

function group(rows: Reader[], key: (r: Reader) => string | null, name: (r: Reader) => string) {
  const n = new Map<string, { key: string; name: string; n: number }>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    const was = n.get(k);
    if (was) was.n++;
    else n.set(k, { key: k, name: name(r), n: 1 });
  }
  return [...n.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
