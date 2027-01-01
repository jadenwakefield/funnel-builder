"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";
import type { BoardView } from "./view";

// Something on the board that stays the same size on screen however far it's
// zoomed: a page's name, the tools on a block. `span` keeps it as wide as that
// much of the board.
export function Upright({ view, span, shift = "", style, ...rest }: { view: BoardView; span?: number; shift?: string } & ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () =>
      view.subscribe(({ z }) => {
        const el = ref.current;
        if (!el) return;
        el.style.transform = `${shift} scale(${1 / z})`;
        if (span) el.style.width = `${span * z}px`;
      }),
    [view, span, shift],
  );
  return <div ref={ref} style={style} {...rest} />;
}
