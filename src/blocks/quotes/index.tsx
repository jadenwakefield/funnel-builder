import { MessageSquareQuote as Icon } from "lucide-react";
import type { BlockDef } from "../types";
import { imageOr, items, Placeholder, str } from "../shared";

// What fans or press have said. One shows big; several sit side by side and
// swipe on a phone.
export const quotes: BlockDef = {
  type: "quotes",
  label: "Fan quotes",
  icon: Icon,
  group: "Content",
  styleDefaults: { width: "full" },
  defaults: () => ({ quotes: [{ text: "", name: "", from: "", photo: "" }] }),
  fields: [
    {
      key: "quotes",
      label: "Quotes",
      kind: "list",
      itemLabel: "quote",
      help: "Real words from real people: comments, messages, reviews. Ask before you use someone's name or photo.",
      newItem: () => ({ text: "", name: "", from: "", photo: "" }),
      itemSummary: (p) => str(p.text).slice(0, 40) || "New quote",
      fields: [
        { key: "text", label: "What they said", kind: "textarea", rows: 3 },
        { key: "name", label: "Who said it", kind: "text", placeholder: "Sam" },
        { key: "from", label: "Where (optional)", kind: "text", placeholder: "Instagram comment" },
        { key: "photo", label: "Photo (optional)", kind: "image" },
      ],
    },
  ],
  summary: (p) => {
    const n = items(p.quotes).filter((q) => str(q.text).trim()).length;
    return `${n} ${n === 1 ? "quote" : "quotes"}`;
  },
  Render: function QuotesRender({ block }) {
    const list = items(block.props.quotes).filter((q) => str(q.text).trim());
    if (list.length === 0) return <Placeholder>Add something a fan has said about your music.</Placeholder>;
    const one = list.length === 1;
    return (
      <ul
        className={
          one
            ? "mx-auto max-w-2xl"
            : "-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] @xl:mx-0 @xl:grid @xl:grid-cols-2 @xl:overflow-visible @xl:px-0 @3xl:grid-cols-3"
        }
      >
        {list.map((q, i) => {
          const photo = imageOr(q.photo, "");
          return (
            <li
              key={i}
              className={
                one
                  ? "text-center"
                  : "flex w-[82%] shrink-0 snap-center flex-col justify-between gap-5 rounded-[1.5rem] border border-[color-mix(in_srgb,var(--fb-text)_9%,transparent)] bg-[var(--fb-surface)] p-6 text-left text-[var(--fb-text)] @xl:w-auto"
              }
            >
              <blockquote className={one ? "text-2xl leading-snug font-medium text-balance @xl:text-3xl" : "text-[17px] leading-relaxed text-pretty"}>
                {`“${str(q.text).trim().replace(/^["“]|["”]$/g, "")}”`}
              </blockquote>
              {(str(q.name) || str(q.from) || photo) && (
                <p className={`flex items-center gap-3 text-sm ${one ? "mt-5 justify-center" : ""}`}>
                  {photo && (
                    // eslint-disable-next-line @next/next/no-img-element -- images come from any host the artist picks
                    <img src={photo} alt="" loading="lazy" className="size-10 rounded-full object-cover" />
                  )}
                  <span className="text-left">
                    {str(q.name) && <span className="block font-semibold">{str(q.name)}</span>}
                    {str(q.from) && <span className="block text-[var(--fb-muted)]">{str(q.from)}</span>}
                  </span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    );
  },
};
