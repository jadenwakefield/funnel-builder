import { Pilcrow as Icon } from "lucide-react";
import { Markdown } from "@/lib/markdown";
import type { BlockDef } from "../types";
import { str } from "../shared";

export const text: BlockDef = {
  type: "text",
  label: "Text",
  icon: Icon,
  group: "Content",
  defaults: () => ({ text: "Write something here.", size: "normal" }),
  fields: [
    {
      key: "text",
      label: "Text",
      kind: "textarea",
      rows: 6,
      styled: true,
    },
    {
      key: "size",
      label: "Size",
      kind: "select",
      options: [
        { value: "small", label: "Small" },
        { value: "normal", label: "Normal" },
        { value: "large", label: "Large" },
      ],
    },
  ],
  summary: (p) => str(p.text).slice(0, 60),
  Render: ({ block }) => {
    const size = { small: "text-sm", normal: "text-base", large: "text-lg @xl:text-xl" }[str(block.props.size, "normal")] ?? "text-base";
    return <Markdown text={str(block.props.text)} className={`${size} leading-relaxed text-pretty`} />;
  },
};
