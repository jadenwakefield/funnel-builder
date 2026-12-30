import { CalendarDays as Icon } from "lucide-react";
import { useRuntime } from "@/runtime/context";
import { showDay, upcoming } from "@/lib/shows";
import type { BlockDef } from "../types";
import { items, Placeholder, str } from "../shared";

// Tour dates, soonest first. A show drops off by itself the day after.
export const shows: BlockDef = {
  type: "shows",
  label: "Tour dates",
  icon: Icon,
  group: "Action",
  defaults: () => ({ title: "On tour", shows: [{ date: "", city: "", venue: "", link: "", status: "sale" }], none: "No shows right now. Join the list to hear first." }),
  fields: [
    { key: "title", label: "Heading (optional)", kind: "text" },
    {
      key: "shows",
      label: "Shows",
      kind: "list",
      itemLabel: "show",
      help: "Fans see the soonest first. A show disappears for them the day after it's played.",
      newItem: () => ({ date: "", city: "", venue: "", link: "", status: "sale" }),
      itemSummary: (p) => {
        const d = showDay(str(p.date));
        return [d && `${d.day} ${d.month}`, str(p.city)].filter(Boolean).join(" · ") || "New show";
      },
      fields: [
        { key: "date", label: "Date", kind: "date" },
        { key: "city", label: "City", kind: "text", placeholder: "Sydney" },
        { key: "venue", label: "Venue", kind: "text", placeholder: "Oxford Art Factory" },
        { key: "link", label: "Ticket link", kind: "url", placeholder: "https://..." },
        {
          key: "status",
          label: "Tickets",
          kind: "select",
          options: [
            { value: "sale", label: "On sale" },
            { value: "free", label: "Free entry" },
            { value: "low", label: "Nearly sold out" },
            { value: "sold", label: "Sold out" },
          ],
        },
      ],
    },
    { key: "none", label: "When there are no shows left", kind: "text" },
  ],
  summary: (p) => {
    const n = items(p.shows).filter((s) => showDay(str(s.date))).length;
    return `${n} ${n === 1 ? "show" : "shows"}`;
  },
  Render: function ShowsRender({ block }) {
    const rt = useRuntime();
    const p = block.props;
    const all = items(p.shows)
      .map((s) => ({ date: str(s.date), city: str(s.city).trim(), venue: str(s.venue).trim(), link: str(s.link).trim(), status: str(s.status, "sale") }))
      .filter((s) => s.city || s.venue || s.date);
    if (all.length === 0) return <Placeholder rows>Add your shows in the settings.</Placeholder>;
    const next = upcoming(all, rt.state.now);
    return (
      <section className="text-left">
        {str(p.title) && <h2 className="mb-4 font-[family-name:var(--fb-heading-font)] text-2xl font-bold tracking-tight @xl:text-3xl">{str(p.title)}</h2>}
        {next.length === 0 && <p className="text-[var(--fb-muted)]">{str(p.none)}</p>}
        <ul className="divide-y divide-[color-mix(in_srgb,var(--fb-text)_12%,transparent)] border-y border-[color-mix(in_srgb,var(--fb-text)_12%,transparent)]">
          {next.map((s, i) => {
            const d = showDay(s.date);
            const sold = s.status === "sold";
            const link = /^https?:\/\//i.test(s.link) && !sold ? s.link : "";
            return (
              <li key={i} className="flex items-center gap-4 py-4">
                <div className="w-12 shrink-0 text-center leading-none">
                  {d ? (
                    <>
                      <span className="block text-2xl font-bold tabular-nums">{d.day}</span>
                      <span className="mt-1 block text-sm text-[var(--fb-accent)]">{d.month}</span>
                    </>
                  ) : (
                    <span className="text-sm text-[var(--fb-muted)]">Soon</span>
                  )}
                </div>
                <div className={`min-w-0 flex-1 ${sold ? "opacity-55" : ""}`}>
                  <p className="text-[17px] leading-snug font-semibold">{s.city || s.venue}</p>
                  <p className="text-sm leading-snug text-[var(--fb-muted)]">{[s.city && s.venue, d?.weekday].filter(Boolean).join(" · ")}</p>
                  {s.status === "low" && <p className="mt-0.5 text-sm font-medium text-[var(--fb-accent)]">Nearly sold out</p>}
                </div>
                {link ? (
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${s.status === "free" ? "Free entry" : "Tickets"}, ${s.city || s.venue}`}
                    onClick={(e) => (rt.mode === "live" ? rt.click(block.id, `Tickets: ${s.city || s.venue}`) : e.preventDefault())}
                    className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[var(--fb-accent)] px-5 text-[15px] font-semibold text-[var(--fb-accent-text)] transition hover:brightness-110 active:scale-[0.98]"
                  >
                    {s.status === "free" ? "Free" : "Tickets"}
                  </a>
                ) : (
                  <span className="shrink-0 px-2 text-sm text-[var(--fb-muted)]">{sold ? "Sold out" : s.status === "free" ? "Free entry" : "Soon"}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );
  },
};
