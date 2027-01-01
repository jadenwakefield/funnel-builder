"use client";

// The controls every settings panel in the editor is made from.

import { ChevronDown, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Switch } from "@/components/ui/switch";

export const input =
  "w-full rounded-md border border-input bg-foreground/[0.04] px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 hover:border-foreground/25 focus:border-foreground/50 focus:ring-3 focus:ring-foreground/10 aria-invalid:border-destructive";

export function Row({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[0.8125rem] font-medium text-foreground/90">{label}</span>
      {children}
      {help && <span className="block text-xs leading-snug text-muted-foreground [overflow-wrap:anywhere]">{help}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1 text-sm">
      <span>
        {label}
        {help && <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{help}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

export function Select({ className = "", children, ...rest }: ComponentProps<"select">) {
  return (
    <span className={`relative block w-full min-w-0 ${className}`}>
      <select {...rest} className={`${input} cursor-pointer appearance-none truncate pr-9 [&_option]:bg-popover`}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
    </span>
  );
}

export function ColourInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <span className="relative flex h-10 items-center gap-2.5 rounded-md border border-input bg-foreground/[0.04] px-2 transition-colors focus-within:border-foreground/50 hover:border-foreground/25">
      <span className="size-6 shrink-0 rounded-full ring-1 ring-white/20 ring-inset" style={{ background: value }} aria-hidden />
      <span className="text-[0.8125rem] text-muted-foreground tabular-nums">{value.toUpperCase()}</span>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
    </span>
  );
}

type Option<T extends string> = { value: T; label: string; icon?: LucideIcon; className?: string; mark?: boolean };

// A few choices, all in sight: pressing one is quicker than opening a list.
export function Choice<T extends string>({ label, value, onChange, options, tabs }: { label?: string; value: T; onChange: (v: T) => void; options: readonly Option<T>[]; tabs?: boolean }) {
  return (
    <div className="space-y-1.5">
      {label && <span className="block text-[0.8125rem] font-medium text-foreground/90">{label}</span>}
      <div role={tabs ? "tablist" : "group"} aria-label={label} className="flex gap-0.5 rounded-md bg-foreground/[0.06] p-1">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              {...(tabs ? { role: "tab", "aria-selected": on } : { "aria-pressed": on })}
              onClick={() => onChange(o.value)}
              className={`flex h-8 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[9px] px-1.5 text-[0.8125rem] transition-colors ${on ? "bg-foreground/15 font-medium text-foreground" : "text-muted-foreground hover:text-foreground"} ${o.className ?? ""}`}
            >
              {o.icon && <o.icon className="size-4 shrink-0" aria-hidden />}
              <span className="truncate">{o.label}</span>
              {o.mark && <span className="size-1.5 rounded-full bg-gold" aria-label="On" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
