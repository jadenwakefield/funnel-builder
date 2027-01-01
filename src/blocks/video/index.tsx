import { Video as Icon } from "lucide-react";
import { parseEmbed, PROVIDER_NAMES } from "@/lib/embeds";
import { EmbedPlayer } from "@/runtime/EmbedPlayer";
import type { BlockDef } from "../types";
import { Placeholder, str } from "../shared";

const VIDEO_PROVIDERS = new Set(["youtube", "vimeo", "mp4"]);

export const video: BlockDef = {
  type: "video",
  label: "Video",
  icon: Icon,
  group: "Media",
  defaults: () => ({ url: "", title: "" }),
  fields: [
    { key: "url", label: "Video link", kind: "url", placeholder: "https://youtube.com/watch?v=...", help: "YouTube, Vimeo or a link to an MP4." },
    { key: "title", label: "Name (for screen readers)", kind: "text" },
  ],
  summary: (p) => {
    const e = parseEmbed(str(p.url));
    return e && VIDEO_PROVIDERS.has(e.provider) ? PROVIDER_NAMES[e.provider] : "No video yet";
  },
  Render: function VideoRender({ block }) {
    const raw = str(block.props.url);
    const embed = parseEmbed(raw);
    if (!embed || !VIDEO_PROVIDERS.has(embed.provider)) {
      return <Placeholder player>{raw ? "That link isn't a YouTube, Vimeo or MP4 link." : "Paste a video link in the settings."}</Placeholder>;
    }
    return <EmbedPlayer blockId={block.id} embed={embed} title={str(block.props.title, "Video")} />;
  },
};
