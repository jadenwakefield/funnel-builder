"use client";

// The lines between pages: from the button or form a fan uses to the page it
// opens, and from joining to the emails that follow.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FlowLink } from "@/lib/flow";
import type { Funnel } from "@/lib/types";
import type { BoardView } from "./view";

type Line = { key: string; d: string; x: number; y: number; ex: number; ey: number; on: boolean; soft: boolean };

export function Flow({ view, funnel, links, joins, active, layout }: { view: BoardView; funnel: Funnel; links: FlowLink[]; joins: { stepId: string; blockId: string } | null; active: string | null; layout: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [lines, setLines] = useState<Line[]>([]);

  useLayoutEffect(() => view.subscribe(({ z }) => svg.current?.style.setProperty("--line", String(1.75 / z))), [view]);

  // After the board has attached itself, which happens as it is laid out.
  useEffect(() => {
    const board = view.el;
    if (!board) return;
    const frameOf = (id: string) => board.querySelector(`[data-frame="${id}"]`);
    const draw = () => {
      const next: Line[] = [];
      const landed = new Map<string, number>();
      const add = (key: string, fromFrame: Element | null, fromEl: Element | null, toFrame: Element | null, on: boolean, soft = false) => {
        if (!fromFrame || !toFrame) return;
        const a = view.rectOf(fromFrame);
        const b = view.rectOf(toFrame);
        const s = fromEl ? view.rectOf(fromEl) : { ...a, y: a.y + 80, h: 0 };
        const forward = b.x > a.x;
        const nth = landed.get(key.split(">")[1]) ?? 0;
        landed.set(key.split(">")[1], nth + 1);
        const x = forward ? a.x + a.w : a.x;
        const y = Math.min(Math.max(s.y + s.h / 2, a.y + 24), a.y + a.h - 24);
        const ex = forward ? b.x : b.x + b.w;
        const ey = b.y + 56 + nth * 26;
        const bend = Math.max(70, Math.min(240, Math.abs(ex - x) * 0.5)) * (forward ? 1 : -1);
        next.push({ key, d: `M${x} ${y} C${x + bend} ${y} ${ex - bend} ${ey} ${ex} ${ey}`, x, y, ex, ey, on, soft });
      };
      for (const l of links) {
        const f = frameOf(l.from);
        add(`${l.blockId}>${l.to}`, f, f?.querySelector(`[data-block-id="${l.blockId}"]`) ?? null, frameOf(l.to), active === l.blockId);
      }
      if (joins) add(`join>emails`, frameOf(joins.stepId), board.querySelector(`[data-block-id="${joins.blockId}"]`), board.querySelector("[data-emails]"), false, true);
      setLines((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    draw();
    const ro = new ResizeObserver(draw);
    board.querySelectorAll("[data-frame], [data-emails]").forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [view, funnel, links, joins, active, layout]);

  return (
    <svg ref={svg} aria-hidden className="pointer-events-none absolute top-0 left-0 size-px overflow-visible" fill="none">
      {lines.map((l) => (
        <g key={l.key} className={`transition-[opacity] duration-200 ${l.on ? "text-select opacity-100" : "text-foreground"} ${l.soft ? "opacity-25" : l.on ? "" : "opacity-45"}`}>
          <path d={l.d} stroke="currentColor" style={{ strokeWidth: "calc(var(--line, 2) * 1px)", strokeDasharray: l.soft ? "calc(var(--line, 2) * 4px) calc(var(--line, 2) * 4px)" : undefined }} strokeLinecap="round" />
          <circle cx={l.x} cy={l.y} fill="currentColor" style={{ r: "calc(var(--line, 2) * 2px)" }} />
          <circle cx={l.ex} cy={l.ey} fill="currentColor" style={{ r: "calc(var(--line, 2) * 2.6px)" }} />
        </g>
      ))}
    </svg>
  );
}
