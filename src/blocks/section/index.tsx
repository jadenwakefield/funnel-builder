import { Square as Icon } from "lucide-react";
import type { BlockDef } from "../types";
import { str } from "../shared";

const PADDING: Record<string, string> = { s: "p-4", m: "p-6 @xl:p-10", l: "p-8 @xl:p-16" };

export const section: BlockDef = {
  type: "section",
  label: "Section",
  icon: Icon,
  group: "Layout",
  styleDefaults: { width: "full" },
  defaults: () => ({ background: "surface", colour: "#1f2937", image: "", padding: "m" }),
  lists: () => 1,
  fields: [
    {
      key: "background",
      label: "Background",
      kind: "select",
      options: [
        { value: "surface", label: "Theme panel colour" },
        { value: "accent", label: "Theme accent colour" },
        { value: "colour", label: "Pick a colour" },
        { value: "image", label: "Image" },
      ],
    },
    { key: "colour", label: "Colour", kind: "colour", showIf: (p) => p.background === "colour" },
    { key: "image", label: "Image link", kind: "url", placeholder: "https://...", showIf: (p) => p.background === "image" },
    {
      key: "padding",
      label: "Inside spacing",
      kind: "select",
      options: [
        { value: "s", label: "Small" },
        { value: "m", label: "Medium" },
        { value: "l", label: "Large" },
      ],
    },
  ],
  summary: () => "Section",
  Render: ({ block, renderList }) => {
    const p = block.props;
    const style: React.CSSProperties = {};
    let cls = "";
    if (p.background === "accent") cls = "bg-[var(--fb-accent)] text-[var(--fb-accent-text)]";
    else if (p.background === "colour") style.background = str(p.colour, "#1f2937");
    else if (p.background === "image" && /^https?:\/\//.test(str(p.image))) {
      style.backgroundImage = `linear-gradient(rgb(0 0 0 / 0.45), rgb(0 0 0 / 0.45)), url(${JSON.stringify(str(p.image))})`;
      style.backgroundSize = "cover";
      style.backgroundPosition = "center";
      cls = "text-white";
    } else cls = "bg-[var(--fb-surface)]";
    return (
      <div className={`rounded-[var(--fb-radius)] ${PADDING[str(p.padding, "m")] ?? PADDING.m} ${cls}`} style={style}>
        {renderList?.(0)}
      </div>
    );
  },
};
