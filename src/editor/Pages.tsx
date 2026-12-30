"use client";

// A funnel's first few pages, standing side by side. Drawn in the browser only:
// they're pictures, so the page around them never waits for them.

import type { Funnel } from "@/lib/types";
import { useInBrowser } from "@/lib/useInBrowser";
import { Thumb } from "./Thumb";

export function Pages({ funnel, width = 132, most = 3, className = "" }: { funnel: Funnel; width?: number; most?: number; className?: string }) {
  const ready = useInBrowser();
  const steps = funnel.steps.slice(0, most);
  const more = funnel.steps.length - steps.length;
  return (
    <div aria-hidden className={`relative overflow-hidden bg-background ${className}`} style={{ backgroundImage: `radial-gradient(80% 90% at 50% 120%, color-mix(in srgb, ${funnel.theme.accent} 20%, transparent), transparent)` }}>
      {ready && (
        <div className="late-in absolute inset-x-0 top-7 flex justify-center gap-4 px-5">
          {steps.map((s, i) => (
            <div key={s.id} className="shrink-0 transition-transform duration-500 ease-out group-hover:-translate-y-1.5 motion-reduce:transition-none" style={{ transitionDelay: `${i * 35}ms` }}>
              <Thumb funnel={funnel} stepId={s.id} width={width} height={width * 2.1} className="rounded-t-xl shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_18px_40px_rgb(0_0_0/0.5)]" />
            </div>
          ))}
        </div>
      )}
      {more > 0 && <span className="absolute right-3 bottom-3 rounded-md bg-black/70 px-2 py-1 text-xs font-medium text-white backdrop-blur">{`+${more} more`}</span>}
    </div>
  );
}
