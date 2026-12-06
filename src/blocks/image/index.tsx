import { Image as Icon } from "lucide-react";
import type { BlockDef } from "../types";
import { Placeholder, str } from "../shared";

export const image: BlockDef = {
  type: "image",
  label: "Image",
  icon: Icon,
  group: "Media",
  defaults: () => ({ src: "", alt: "", link: "", rounded: "yes" }),
  fields: [
    { key: "src", label: "Image link", kind: "url", placeholder: "https://...", help: "Uploads come with the database (version 1b)." },
    { key: "alt", label: "Describe the image", kind: "text", help: "Read out by screen readers." },
    { key: "link", label: "Opens a link when tapped (optional)", kind: "url", placeholder: "https://..." },
    {
      key: "rounded",
      label: "Rounded corners",
      kind: "select",
      options: [
        { value: "yes", label: "Yes" },
        { value: "no", label: "No" },
      ],
    },
  ],
  summary: (p) => str(p.alt) || "Image",
  Render: ({ block }) => {
    const src = str(block.props.src);
    if (!/^https?:\/\//.test(src)) return <Placeholder>Add an image link in the settings.</Placeholder>;
    const img = (
      // eslint-disable-next-line @next/next/no-img-element -- images come from any host the user picks
      <img
        src={src}
        alt={str(block.props.alt)}
        loading="lazy"
        className={`block h-auto w-full ${block.props.rounded === "no" ? "" : "rounded-[var(--fb-radius)]"}`}
      />
    );
    const link = str(block.props.link);
    return /^https?:\/\//.test(link) ? (
      <a href={link} target="_blank" rel="noopener noreferrer">
        {img}
      </a>
    ) : (
      img
    );
  },
};
