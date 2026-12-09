import { PanelTop as Icon } from "lucide-react";
import { useRuntime } from "@/runtime/context";
import type { BlockDef } from "../types";
import { imageOr, onCoverError, str, videoThumbnail } from "../shared";

// A full-width photo header: logo and artist name at the top, a small line and
// a big italic title over a fade into the page colour. Best as the first block.
export const hero: BlockDef = {
  type: "hero",
  label: "Hero",
  icon: Icon,
  group: "Content",
  styleDefaults: { align: "center", width: "full", spaceAbove: "none", spaceBelow: "m" },
  defaults: () => ({
    image: "",
    logo: "",
    artist: "Your artist name",
    eyebrow: "Watch the official music video",
    title: "Song title",
    height: "tall",
  }),
  fields: [
    { key: "image", label: "Background photo link", kind: "url", placeholder: "https://...", help: "Leave empty to use the cover of the video on this page." },
    { key: "logo", label: "Logo link (optional)", kind: "url", placeholder: "https://..." },
    { key: "artist", label: "Artist name", kind: "text" },
    { key: "eyebrow", label: "Small line above the title", kind: "text" },
    { key: "title", label: "Title", kind: "text" },
    {
      key: "height",
      label: "Height",
      kind: "select",
      options: [
        { value: "tall", label: "Tall" },
        { value: "short", label: "Short" },
      ],
    },
  ],
  summary: (p) => str(p.title) || str(p.artist) || "Hero",
  Render: function HeroRender({ block }) {
    const rt = useRuntime();
    const p = block.props;
    const image = imageOr(p.image, videoThumbnail(rt.step.blocks));
    const logo = imageOr(p.logo, "");
    // Bleed past the page padding; pull up to the top edge when it's the first block.
    const first = rt.step.blocks[0]?.id === block.id;
    return (
      <header
        className={`relative -mx-5 overflow-hidden @xl:-mx-8 ${first ? "-mt-8 @xl:-mt-12" : ""} ${
          p.height === "short" ? "min-h-72" : "min-h-[26rem] @xl:min-h-[30rem]"
        } flex flex-col items-center justify-between text-center`}
      >
        {image && (
          // eslint-disable-next-line @next/next/no-img-element -- images come from any host the artist picks
          <img src={image} alt="" aria-hidden onError={onCoverError} className="absolute inset-0 size-full object-cover object-center" />
        )}
        {/* Darken the top for the name, fade the bottom into the page. */}
        <div
          aria-hidden
          className="absolute inset-0 bg-[linear-gradient(to_bottom,color-mix(in_srgb,var(--fb-bg)_70%,transparent)_0%,color-mix(in_srgb,var(--fb-bg)_15%,transparent)_35%,color-mix(in_srgb,var(--fb-bg)_55%,transparent)_65%,var(--fb-bg)_100%)]"
        />
        <div className="relative flex flex-col items-center gap-3 px-5 pt-10">
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element -- as above
            <img src={logo} alt="" aria-hidden className="h-10 w-auto" />
          )}
          {str(p.artist) && (
            <p className="text-sm font-medium tracking-[0.35em] uppercase drop-shadow">{str(p.artist)}</p>
          )}
        </div>
        <div className="relative px-5 pb-4">
          {str(p.eyebrow) && <p className="text-base drop-shadow @xl:text-lg">{str(p.eyebrow)}</p>}
          <h1 className="mt-1 font-[family-name:var(--font-display),Georgia,serif] text-5xl leading-tight font-medium text-balance italic drop-shadow-lg @xl:text-6xl">
            {str(p.title)}
          </h1>
        </div>
      </header>
    );
  },
};
