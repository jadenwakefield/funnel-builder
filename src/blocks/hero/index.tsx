import { PanelTop as Icon } from "lucide-react";
import { useRuntime } from "@/runtime/context";
import type { BlockDef } from "../types";
import { imageOr, onCoverError, str, videoThumbnail } from "../shared";

const SERIF = "font-[family-name:var(--font-display),Georgia,serif]";
const SANS = "font-[family-name:var(--font-geist-sans),system-ui,sans-serif]";
const MONO = "font-[family-name:var(--font-geist-mono),ui-monospace,monospace]";

// The title's fonts. The first is what every page had before there was a choice.
// name: the artist name above it, in letters that go with the title.
const TITLES: Record<string, { label: string; title: string; name: string }> = {
  elegant: { label: "Elegant (slanted)", title: `${SERIF} text-[3.25rem] leading-[1.05] font-medium tracking-tight italic @xl:text-7xl`, name: SERIF },
  classic: { label: "Classic", title: `${SERIF} text-5xl leading-[1.08] font-medium tracking-tight @xl:text-7xl`, name: SERIF },
  clean: { label: "Clean", title: `${SANS} text-[2.75rem] leading-[1.06] font-bold tracking-tight @xl:text-6xl`, name: SANS },
  poster: { label: "Bold capitals", title: "font-[family-name:var(--font-poster),Impact,sans-serif] text-[3.25rem] leading-[1.1] tracking-wide uppercase @xl:text-7xl", name: SANS },
  hand: { label: "Handwritten", title: "font-[family-name:var(--font-hand),cursive] text-6xl leading-[0.95] font-bold @xl:text-8xl", name: SANS },
  typewriter: { label: "Typewriter", title: `${MONO} text-4xl leading-[1.12] font-semibold tracking-tight @xl:text-5xl`, name: MONO },
};

// A full-width photo header: logo and artist name at the top, a small line and
// a big title over a fade into the page colour. Best as the first block.
export const hero: BlockDef = {
  type: "hero",
  label: "Cover",
  icon: Icon,
  group: "Content",
  styleDefaults: { align: "center", width: "full", spaceAbove: "none", spaceBelow: "m" },
  defaults: () => ({
    image: "",
    logo: "",
    artist: "Your artist name",
    eyebrow: "Watch the official music video",
    title: "Song title",
    titleFont: "elegant",
    height: "tall",
  }),
  fields: [
    { key: "image", label: "Background photo", kind: "image", help: "Leave empty to use the cover of the video on this page." },
    { key: "logo", label: "Logo (optional)", kind: "image", help: "A PNG with a see-through background looks best." },
    { key: "artist", label: "Artist name", kind: "text" },
    { key: "eyebrow", label: "Small line above the title", kind: "text" },
    { key: "title", label: "Title", kind: "text" },
    { key: "titleFont", label: "Title font", kind: "select", options: Object.entries(TITLES).map(([value, t]) => ({ value, label: t.label })) },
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
  summary: (p) => str(p.title) || str(p.artist) || "Cover",
  Render: function HeroRender({ block }) {
    const rt = useRuntime();
    const p = block.props;
    const image = imageOr(p.image, videoThumbnail(rt.step.blocks));
    const logo = imageOr(p.logo, "");
    const font = TITLES[str(p.titleFont)] ?? TITLES.elegant;
    // Pull up to the top edge when it's the first block. Straight on the page, reach both
    // edges of the screen; inside columns, only past the page padding.
    const first = rt.step.blocks[0]?.id === block.id;
    const edges = rt.step.blocks.some((b) => b.id === block.id);
    return (
      <header
        className={`relative overflow-hidden ${edges ? "mx-[calc(50%-50cqw)]" : "-mx-5 @xl:-mx-8"} ${first ? "-mt-8 @xl:-mt-12" : ""} ${
          p.height === "short" ? "min-h-72" : "min-h-[28rem] @xl:min-h-[32rem]"
        } flex flex-col items-center justify-between text-center`}
      >
        {image && (
          <>
            {/* On a wide screen a soft copy fills the sides and the photo melts into it. Stretching
                the photo itself would crop faces out of tall pictures. */}
            {edges && (
              // eslint-disable-next-line @next/next/no-img-element -- images come from any host the artist picks
              <img src={image} alt="" aria-hidden onError={onCoverError} className="absolute inset-0 hidden size-full scale-110 object-cover object-center opacity-55 blur-3xl @5xl:block" />
            )}
            {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
            <img
              src={image}
              alt=""
              aria-hidden
              fetchPriority="high"
              onError={onCoverError}
              className="absolute inset-y-0 left-1/2 h-full w-full max-w-5xl -translate-x-1/2 object-cover object-center @5xl:[mask-image:linear-gradient(to_right,transparent,black_22%,black_78%,transparent)]"
            />
          </>
        )}
        {!image && (
          // No photo yet: a glow in the brand colour, so the top is never just empty.
          // On a wide screen it fades out at the sides, where the page is wider than it.
          <div
            aria-hidden
            className="absolute inset-0 @xl:[mask-image:linear-gradient(to_right,transparent,black_25%,black_75%,transparent)] bg-[radial-gradient(75%_55%_at_68%_22%,color-mix(in_srgb,var(--fb-accent)_32%,transparent),transparent_70%),radial-gradient(60%_45%_at_15%_55%,color-mix(in_srgb,var(--fb-accent)_12%,transparent),transparent_70%)]"
          />
        )}
        {/* Darken the top for the name, fade the bottom into the page. */}
        <div
          aria-hidden
          className="absolute inset-0 bg-[linear-gradient(to_bottom,color-mix(in_srgb,var(--fb-bg)_70%,transparent)_0%,color-mix(in_srgb,var(--fb-bg)_15%,transparent)_35%,color-mix(in_srgb,var(--fb-bg)_55%,transparent)_65%,var(--fb-bg)_100%)]"
        />
        <div aria-hidden className="fb-grain pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_bottom,black_55%,transparent_95%)]" />
        <div className="relative flex flex-col items-center gap-3 px-5 pt-10">
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element -- as above
            <img src={logo} alt="" aria-hidden className="h-10 w-auto" />
          )}
          {str(p.artist) && (
            <>
              <p className={`pl-[0.4em] ${font.name} text-[15px] tracking-[0.4em] uppercase drop-shadow-[0_1px_8px_color-mix(in_srgb,var(--fb-bg)_60%,transparent)]`}>
                {str(p.artist)}
              </p>
              <span aria-hidden className="h-px w-10 bg-[linear-gradient(90deg,transparent,var(--fb-accent),transparent)]" />
            </>
          )}
        </div>
        <div className="relative px-5 pb-4">
          {str(p.eyebrow) && (
            <p className="text-[15px] tracking-wide text-[color-mix(in_srgb,var(--fb-text)_88%,transparent)] drop-shadow-[0_1px_8px_color-mix(in_srgb,var(--fb-bg)_70%,transparent)] @xl:text-lg">
              {str(p.eyebrow)}
            </p>
          )}
          <h1 className={`mt-1 ${font.title} text-balance [text-shadow:0_2px_24px_color-mix(in_srgb,var(--fb-bg)_60%,transparent),0_0_40px_color-mix(in_srgb,var(--fb-accent)_25%,transparent)]`}>
            {str(p.title)}
          </h1>
        </div>
      </header>
    );
  },
};
