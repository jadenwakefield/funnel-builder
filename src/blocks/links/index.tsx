import { ChevronRight, Link2 as Icon } from "lucide-react";
import { useRuntime } from "@/runtime/context";
import { serviceOf } from "@/lib/services";
import type { BlockDef } from "../types";
import { imageOr, items, Placeholder, str } from "../shared";

// One row per link: streaming services, socials, a shop, anything. The name,
// colour and verb come from the link itself.
export const links: BlockDef = {
  type: "links",
  label: "Links",
  icon: Icon,
  group: "Action",
  styleDefaults: { width: "narrow" },
  defaults: () => ({ title: "Listen now", image: "", links: [{ url: "", label: "" }] }),
  fields: [
    { key: "title", label: "Heading (optional)", kind: "text" },
    { key: "image", label: "Cover art (optional)", kind: "image" },
    {
      key: "links",
      label: "Links",
      kind: "list",
      itemLabel: "link",
      newItem: () => ({ url: "", label: "" }),
      itemSummary: (p) => str(p.label) || serviceOf(str(p.url))?.name || "New link",
      fields: [
        { key: "url", label: "Link", kind: "url", placeholder: "https://open.spotify.com/..." },
        { key: "label", label: "Name (optional)", kind: "text", help: "Leave empty and it's named for you: Spotify, Instagram and so on." },
      ],
    },
  ],
  summary: (p) => {
    const n = items(p.links).filter((l) => serviceOf(str(l.url))).length;
    return n ? `${n} ${n === 1 ? "link" : "links"}` : "No links yet";
  },
  Render: function LinksRender({ block }) {
    const rt = useRuntime();
    const p = block.props;
    const cover = imageOr(p.image, "");
    const rows = items(p.links).flatMap((l) => {
      const service = serviceOf(str(l.url));
      return service ? [{ url: str(l.url).trim(), service, name: str(l.label).trim() || service.name }] : [];
    });
    if (rows.length === 0) return <Placeholder rows>Paste your links in the settings: Spotify, Apple Music, Instagram, anything.</Placeholder>;
    return (
      <div className="overflow-hidden rounded-[1.5rem] border border-[color-mix(in_srgb,var(--fb-text)_9%,transparent)] bg-[var(--fb-surface)] text-left text-[var(--fb-text)]">
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element -- images come from any host the artist picks
          <img src={cover} alt="" loading="lazy" className="aspect-square w-full object-cover" />
        )}
        {str(p.title) && <p className="px-5 pt-5 pb-2 text-center text-xl font-bold tracking-tight text-balance">{str(p.title)}</p>}
        <ul className="divide-y divide-[color-mix(in_srgb,var(--fb-text)_9%,transparent)]">
          {rows.map((r, i) => (
            <li key={i}>
              <a
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => (rt.mode === "live" ? rt.click(block.id, r.name) : e.preventDefault())}
                className="group flex min-h-16 items-center gap-4 px-5 py-3 transition hover:bg-[color-mix(in_srgb,var(--fb-text)_5%,transparent)]"
              >
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: r.service.colour || "var(--fb-accent)" }} />
                <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{r.name}</span>
                <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-[var(--fb-muted)] transition group-hover:text-[var(--fb-text)]">
                  {r.service.verb}
                  <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    );
  },
};
