"use client";

import { ChevronDown, Globe, Phone, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { askCountry } from "@/runtime/fanApi";
import { apiUrl } from "@/lib/site";
import type { Country } from "@/lib/phone";

// Country on its own line, then the mobile. The list opens in the page, under
// Country, not over it: inside Instagram's browser anything floating ends up
// behind the keyboard. The country starts as a guess the fan can change.

type Lib = typeof import("@/lib/phone");

const icon = "pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-[var(--fb-muted)]";
// Only drawn once the country list has loaded, so it's always in the browser. Files
// come from the same place sign-ups go. The line round it is for flags with white edges.
const Flag = ({ src, className = "" }: { src: string; className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={apiUrl(src)} alt="" width={24} height={16} loading="lazy" decoding="async" className={`h-4 w-6 shrink-0 rounded-[3px] object-cover shadow-[0_0_0_1px_color-mix(in_srgb,var(--fb-text)_18%,transparent)] ${className}`} />
);
const fromLanguage = () => (typeof navigator === "undefined" ? "" : (navigator.languages?.map((l) => l.match(/-([A-Z]{2})\b/)?.[1]).find(Boolean) ?? ""));

export function PhoneField({ field, defaultValue, guess }: { field: string; defaultValue?: string; guess: boolean }) {
  const [lib, setLib] = useState<Lib | null>(null);
  const [all, setAll] = useState<Country[]>([]);
  const [country, setCountry] = useState("");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [top, setTop] = useState<Country[]>([]); // the few above the full list
  const from = useRef<"guess" | "number" | "fan">("guess"); // what set the country: the fan's own pick always wins
  const box = useRef<HTMLDivElement>(null);
  const number = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const list = useId();

  useEffect(() => {
    let here = true;
    (async () => {
      const phone = await import("@/lib/phone").catch(() => null);
      if (!here || !phone) return;
      const rows = phone.countries();
      const real = (c: string) => rows.some((r) => r.id === c);
      setLib(phone);
      setAll(rows);
      // The number may be there already: remembered from last time, or filled in by the phone.
      const mine = phone.countryOf(number.current?.value ?? "", "");
      if (mine) {
        from.current = "number";
        return setCountry(mine);
      }
      const language = fromLanguage();
      if (real(language)) setCountry((c) => c || language);
      const place = guess ? await askCountry() : "";
      if (here && from.current === "guess" && real(place)) setCountry(place);
    })();
    return () => {
      here = false;
    };
  }, [guess]);

  const typed = (v: string) => {
    const found = from.current === "fan" ? null : lib?.countryOf(v, country);
    if (!found) return;
    from.current = "number";
    setCountry(found);
  };

  const show = () => {
    setQuery("");
    setAt(0);
    setTop(lib?.common(all, country) ?? []);
    setOpen(true);
    // Room for the list above the keyboard.
    requestAnimationFrame(() => box.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  const close = () => {
    setOpen(false);
    picker.current?.focus({ preventScroll: true });
  };
  const pick = (id: string) => {
    from.current = "fan";
    setCountry(id);
    close();
  };

  const pinned = query.trim() ? [] : top;
  const found = lib && open ? [...pinned, ...lib.search(all, query)] : [];
  const now = all.find((c) => c.id === country);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation(); // closes the list, not the pop-up it's in
      close();
    } else if (e.key === "Enter") {
      e.preventDefault(); // picks, never sends the form
      if (found[at]) pick(found[at].id);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(found.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
      setAt(next);
      document.getElementById(`${list}-${next}`)?.scrollIntoView({ block: "nearest" });
    }
  };

  return (
    <div ref={box} className="scroll-mt-4">
      <input type="hidden" name="country" value={country} />
      <span className="relative block">
        {now && lib ? (
          <Flag src={lib.flag(now.id)} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2" />
        ) : (
          <Globe className={icon} strokeWidth={1.7} aria-hidden />
        )}
        <button
          ref={picker}
          type="button"
          onClick={() => (open ? close() : show())}
          aria-expanded={open}
          aria-label={now ? `Country: ${now.name}, ${now.code}. Change it` : "Pick your country"}
          className={`${field} flex items-center justify-between gap-2 text-left`}
        >
          <span className={`min-w-0 flex-1 truncate ${now ? "" : "text-[var(--fb-muted)]"}`}>{now?.name ?? "Country"}</span>
          {now && <span className="shrink-0 text-[var(--fb-muted)] tabular-nums">{now.code}</span>}
          <ChevronDown className={`size-5 shrink-0 text-[var(--fb-muted)] transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </span>
      {open && (
        <div onKeyDown={onKey} className="mt-2 overflow-hidden rounded-2xl border border-[color-mix(in_srgb,var(--fb-text)_16%,transparent)] bg-[color-mix(in_srgb,var(--fb-text)_5%,var(--fb-bg))]">
          <span className="relative block border-b border-[color-mix(in_srgb,var(--fb-text)_12%,transparent)]">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-[var(--fb-muted)]" strokeWidth={1.7} aria-hidden />
            <input
              autoFocus
              type="text"
              role="combobox"
              aria-expanded
              aria-controls={list}
              aria-activedescendant={found[at] ? `${list}-${at}` : undefined}
              aria-label="Search countries"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setAt(0);
              }}
              placeholder="Search country or code"
              className="min-h-12 w-full bg-transparent pr-4 pl-12 text-base text-[var(--fb-text)] outline-none placeholder:text-[var(--fb-muted)]"
            />
          </span>
          <ul id={list} role="listbox" aria-label="Countries" className="max-h-52 overflow-y-auto overscroll-contain py-1">
            {found.map((c, i) => (
              <li
                key={i < pinned.length ? `top-${c.id}` : c.id}
                id={`${list}-${i}`}
                role="option"
                aria-selected={c.id === country}
                onClick={() => pick(c.id)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 px-4 text-[15px] ${i === at && query ? "bg-[color-mix(in_srgb,var(--fb-accent)_18%,transparent)]" : ""} ${c.id === country ? "font-semibold" : ""} ${i === pinned.length - 1 ? "border-b border-[color-mix(in_srgb,var(--fb-text)_16%,transparent)]" : ""}`}
              >
                {lib && <Flag src={lib.flag(c.id)} />}
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="shrink-0 font-normal text-[var(--fb-muted)] tabular-nums">{c.code}</span>
              </li>
            ))}
          </ul>
          {!found.length && <p className="px-4 pb-3 text-[15px] text-[var(--fb-muted)]">{lib ? "No country matches that." : "Loading countries…"}</p>}
        </div>
      )}
      <span className="relative mt-3 block">
        <Phone className={icon} strokeWidth={1.7} aria-hidden />
        <input
          ref={number}
          name="phone"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          defaultValue={defaultValue}
          onChange={(e) => typed(e.target.value)}
          placeholder="Mobile (optional)"
          aria-label="Mobile (optional)"
          className={field}
        />
      </span>
    </div>
  );
}
