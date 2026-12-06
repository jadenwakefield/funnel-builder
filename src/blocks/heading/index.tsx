import { Heading as Icon } from "lucide-react";
import type { BlockDef } from "../types";
import { str } from "../shared";

const SIZES = {
  big: "text-4xl @xl:text-5xl",
  medium: "text-2xl @xl:text-3xl",
  small: "text-xl",
} as const;

export const heading: BlockDef = {
  type: "heading",
  label: "Heading",
  icon: Icon,
  group: "Content",
  defaults: () => ({ text: "Your headline here", size: "big" }),
  fields: [
    { key: "text", label: "Text", kind: "textarea", rows: 2 },
    {
      key: "size",
      label: "Size",
      kind: "select",
      options: [
        { value: "big", label: "Big" },
        { value: "medium", label: "Medium" },
        { value: "small", label: "Small" },
      ],
    },
  ],
  summary: (p) => str(p.text),
  Render: ({ block }) => {
    const size = SIZES[str(block.props.size, "big") as keyof typeof SIZES] ?? SIZES.big;
    const Tag = block.props.size === "big" ? "h1" : "h2";
    return (
      <Tag className={`${size} font-[family-name:var(--fb-heading-font)] leading-tight font-bold text-balance whitespace-pre-line`}>
        {str(block.props.text)}
      </Tag>
    );
  },
};
