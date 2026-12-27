import { ArrowRight, BadgeCheck as Icon, Check } from "lucide-react";
import { useRuntime, type Fan, type Runtime } from "@/runtime/context";
import type { Block, Props } from "@/lib/types";
import { GiftButton, MailedNote } from "../form";
import type { BlockDef } from "../types";
import { str } from "../shared";

// The page after sign-up: "You're in". Single opt-in (12 Dec), so there's no
// email to go and confirm: it thanks them, shows the email they used (fixable
// in one tap), their download if the form has one, and an optional next step.

// The form that sends fans to this step (or else the funnel's first form),
// so "Wrong email?" can open it again.
function sourceForm(rt: Runtime): { formId: string; stepId: string } | null {
  let first: { formId: string; stepId: string } | null = null;
  for (const s of rt.funnel.steps) {
    const stack: Block[] = [...s.blocks];
    while (stack.length) {
      const b = stack.shift()!;
      stack.push(...(b.children ?? []).flat());
      // A form inside the Reward card is changed in the card, not from here.
      if (b.type !== "form" || b.props.display === "card") continue;
      if (b.props.after === "step" && b.props.afterStep === rt.step.id) return { formId: b.id, stepId: s.id };
      first ??= { formId: b.id, stepId: s.id };
    }
  }
  return first;
}

const SAMPLE = { email: "fan@gmail.com", name: "Sam", mailed: true };

export const inbox: BlockDef = {
  type: "inbox",
  label: "You're in",
  icon: Icon,
  group: "Action",
  styleDefaults: { align: "center", width: "narrow" },
  defaults: () => ({ title: "You're in", message: "Thanks for joining. You'll be the first to hear what's next.", extraLabel: "", extraUrl: "" }),
  fields: [
    { key: "title", label: "Title", kind: "text", help: "Their first name is added if they gave it: \"You're in, Sam\"." },
    { key: "message", label: "Message", kind: "textarea", rows: 2 },
    { key: "extraLabel", label: "Extra button (optional)", kind: "text", placeholder: "Follow me on Instagram" },
    { key: "extraUrl", label: "Extra button link", kind: "url", placeholder: "https://..." },
  ],
  summary: (p) => str(p.title) || "You're in",
  Render: function InboxRender({ block }) {
    const rt = useRuntime();
    const live = rt.mode === "live";
    const form = live ? sourceForm(rt) : null;
    return (
      <InboxView
        p={block.props}
        live={live}
        fan={live ? rt.state.fan : SAMPLE}
        onChangeEmail={form ? () => rt.reopenForm(form.formId, form.stepId) : undefined}
        onExtra={() => rt.click(block.id, str(block.props.extraLabel))}
      />
    );
  },
};

// Also drawn inside the Reward card after a fan signs up there ("You're in"
// without leaving the page), using the settings of the funnel's inbox block.
export function InboxView({
  p,
  live,
  fan,
  onChangeEmail,
  onExtra,
  compact,
}: {
  p: Props;
  live: boolean;
  fan: Fan | null;
  onChangeEmail?: () => void;
  onExtra?: () => void;
  compact?: boolean;
}) {
  const Title = compact ? "p" : "h1";
  const extraUrl = str(p.extraUrl);
  const extra = str(p.extraLabel) && /^https?:\/\//i.test(extraUrl);
  // Blocks saved before 12 Dec have no message.
  const message = str(p.message, "Thanks for joining. You'll be the first to hear what's next.");

  return (
    <div className="text-center">
      <span className={`mx-auto flex size-20 items-center justify-center rounded-full border border-[color-mix(in_srgb,var(--fb-accent)_70%,transparent)] bg-[radial-gradient(circle,color-mix(in_srgb,var(--fb-accent)_20%,transparent),transparent_70%)] text-[var(--fb-accent)] shadow-[0_0_32px_color-mix(in_srgb,var(--fb-accent)_30%,transparent)] ${live ? "fb-pop" : ""}`}>
        <Check className="size-10" strokeWidth={2} aria-hidden />
      </span>
      <Title role="status" className={`mt-6 ${compact ? "text-[2rem]" : "text-[2.25rem]"} leading-tight font-bold tracking-tight text-balance`}>
        {str(p.title, "You're in")}
        {fan?.name ? `, ${fan.name}` : ""}
      </Title>
      <p className="mt-3 text-[17px] leading-snug text-balance text-[color-mix(in_srgb,var(--fb-text)_80%,transparent)]">{message}</p>

      <GiftButton url={fan?.gift} />

      {fan && (
        <p className="mt-6 text-sm text-[var(--fb-muted)]">
          Joined as
          {/* Its own line, so the address never splits at the dot. */}
          <strong className="block font-semibold [overflow-wrap:anywhere] text-[var(--fb-text)]">{fan.email}</strong>
        </p>
      )}
      {onChangeEmail && (
        <button
          type="button"
          onClick={onChangeEmail}
          className="mt-1 text-sm font-medium text-[var(--fb-text)] underline decoration-[color-mix(in_srgb,var(--fb-text)_35%,transparent)] underline-offset-4 hover:decoration-[var(--fb-accent)]"
        >
          Wrong email? Change it
        </button>
      )}
      <MailedNote fan={fan} />

      {extra && (
        <a
          href={extraUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onExtra}
          className="group mt-8 flex min-h-14 w-full items-center justify-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--fb-text)_18%,transparent)] px-6 text-[16px] font-semibold transition hover:border-[color-mix(in_srgb,var(--fb-accent)_60%,transparent)]"
        >
          {str(p.extraLabel)}
          <ArrowRight className="size-4.5 transition-transform group-hover:translate-x-1" aria-hidden />
        </a>
      )}
    </div>
  );
}
