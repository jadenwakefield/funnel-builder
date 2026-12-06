import { SeparatorHorizontal as Icon } from "lucide-react";
import type { BlockDef } from "../types";
import { bool, str } from "../shared";

const HEIGHTS: Record<string, string> = { s: "h-4", m: "h-10", l: "h-20", xl: "h-32" };

export const spacer: BlockDef = {
  type: "spacer",
  label: "Spacer / line",
  icon: Icon,
  group: "Layout",
  defaults: () => ({ height: "m", line: false }),
  fields: [
    {
      key: "height",
      label: "Height",
      kind: "select",
      options: [
        { value: "s", label: "Small" },
        { value: "m", label: "Medium" },
        { value: "l", label: "Large" },
        { value: "xl", label: "Extra large" },
      ],
    },
    { key: "line", label: "Show a line", kind: "toggle" },
  ],
  summary: (p) => (bool(p.line) ? "Line" : "Space"),
  Render: ({ block }) => (
    <div className={`flex items-center ${HEIGHTS[str(block.props.height, "m")] ?? HEIGHTS.m}`} aria-hidden>
      {bool(block.props.line) && <hr className="w-full border-[color-mix(in_srgb,var(--fb-text)_20%,transparent)]" />}
    </div>
  ),
};
