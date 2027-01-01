import { Music as Icon } from "lucide-react";
import { parseEmbed, PROVIDER_NAMES } from "@/lib/embeds";
import { EmbedPlayer } from "@/runtime/EmbedPlayer";
import type { BlockDef } from "../types";
import { Placeholder, str } from "../shared";

export const music: BlockDef = {
  type: "music",
  label: "Music player",
  icon: Icon,
  group: "Media",
  defaults: () => ({ embed: "", title: "" }),
  fields: [
    {
      key: "embed",
      label: "Song link or embed code",
      kind: "textarea",
      rows: 3,
      placeholder: "https://open.spotify.com/track/...",
      help: "Spotify, SoundCloud, YouTube, Apple Music, Bandcamp, or a link to an MP3.",
    },
    { key: "title", label: "Name (for screen readers)", kind: "text", placeholder: "Song name" },
  ],
  summary: (p) => {
    const e = parseEmbed(str(p.embed));
    return e ? `${PROVIDER_NAMES[e.provider]}${p.title ? ` · ${str(p.title)}` : ""}` : "No song yet";
  },
  Render: function MusicRender({ block }) {
    const raw = str(block.props.embed);
    const embed = parseEmbed(raw);
    if (!embed) {
      return (
        <Placeholder player>
          {raw ? "That link isn't one we can play. Try a Spotify, SoundCloud, YouTube, Apple Music or Bandcamp link." : "Paste a song link in the settings."}
        </Placeholder>
      );
    }
    return <EmbedPlayer blockId={block.id} embed={embed} title={str(block.props.title, "Music player")} />;
  },
};
