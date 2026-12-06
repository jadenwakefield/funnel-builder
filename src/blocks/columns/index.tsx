import { Columns2 as Icon } from "lucide-react";
import type { BlockDef } from "../types";
import { str } from "../shared";

// Columns sit side by side from 640px wide and stack on phones. The widths are
// container queries, so the editor's phone view stacks them too.
const GRID: Record<string, string> = {
  "2-equal": "@min-[640px]:grid-cols-2",
  "2-wide-left": "@min-[640px]:grid-cols-[2fr_1fr]",
  "2-wide-right": "@min-[640px]:grid-cols-[1fr_2fr]",
  "3-equal": "@min-[640px]:grid-cols-3",
};

export const columns: BlockDef = {
  type: "columns",
  label: "Columns",
  icon: Icon,
  group: "Layout",
  styleDefaults: { width: "full" },
  defaults: () => ({ count: "2", ratio: "equal" }),
  lists: (p) => (p.count === "3" ? 3 : 2),
  fields: [
    {
      key: "count",
      label: "Columns",
      kind: "select",
      options: [
        { value: "2", label: "Two" },
        { value: "3", label: "Three" },
      ],
      help: "Going from three to two moves the last column's blocks into the second.",
    },
    {
      key: "ratio",
      label: "Widths",
      kind: "select",
      options: [
        { value: "equal", label: "Equal" },
        { value: "wide-left", label: "Wide left" },
        { value: "wide-right", label: "Wide right" },
      ],
      showIf: (p) => p.count !== "3",
    },
  ],
  summary: (p) => `${str(p.count, "2")} columns`,
  Render: ({ block, renderList }) => {
    const count = block.props.count === "3" ? 3 : 2;
    const key = count === 3 ? "3-equal" : `2-${str(block.props.ratio, "equal")}`;
    return (
      <div className={`grid grid-cols-1 gap-6 ${GRID[key] ?? GRID["2-equal"]}`}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="min-w-0">
            {renderList?.(i)}
          </div>
        ))}
      </div>
    );
  },
};
