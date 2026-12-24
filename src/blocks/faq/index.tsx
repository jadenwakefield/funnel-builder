import { ChevronDown, CircleQuestionMark as Icon } from "lucide-react";
import { Markdown } from "@/lib/markdown";
import type { BlockDef } from "../types";
import { items, Placeholder, str } from "../shared";

// Questions that open when tapped. The browser's own <details>, so it works
// with a keyboard and screen reader, and "find on this page" can open them.
export const faq: BlockDef = {
  type: "faq",
  label: "Questions",
  icon: Icon,
  group: "Content",
  defaults: () => ({ title: "", questions: [{ q: "", a: "" }] }),
  fields: [
    { key: "title", label: "Heading (optional)", kind: "text", placeholder: "Questions" },
    {
      key: "questions",
      label: "Questions",
      kind: "list",
      itemLabel: "question",
      newItem: () => ({ q: "", a: "" }),
      itemSummary: (p) => str(p.q) || "New question",
      fields: [
        { key: "q", label: "Question", kind: "text", placeholder: "When does my shirt arrive?" },
        { key: "a", label: "Answer", kind: "textarea", rows: 3, help: "**bold**, *italic*, [link text](https://...)" },
      ],
    },
  ],
  summary: (p) => {
    const n = items(p.questions).filter((x) => str(x.q).trim()).length;
    return `${n} ${n === 1 ? "question" : "questions"}`;
  },
  Render: function FaqRender({ block }) {
    const p = block.props;
    const list = items(p.questions).filter((x) => str(x.q).trim() && str(x.a).trim());
    if (list.length === 0) return <Placeholder>Add a question and its answer in the settings.</Placeholder>;
    return (
      <section className="text-left">
        {str(p.title) && <h2 className="mb-3 font-[family-name:var(--fb-heading-font)] text-2xl font-bold tracking-tight @xl:text-3xl">{str(p.title)}</h2>}
        <div className="divide-y divide-[color-mix(in_srgb,var(--fb-text)_12%,transparent)] border-y border-[color-mix(in_srgb,var(--fb-text)_12%,transparent)]">
          {list.map((x, i) => (
            <details key={i} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                {str(x.q)}
                <ChevronDown className="size-5 shrink-0 text-[var(--fb-muted)] transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <Markdown text={str(x.a)} className="pr-9 pb-5 leading-relaxed text-[color-mix(in_srgb,var(--fb-text)_80%,transparent)]" />
            </details>
          ))}
        </div>
      </section>
    );
  },
};
