import { ArrowRight, ArrowUpRight, MailCheck as Icon, MailCheck } from "lucide-react";
import { useRuntime, type Fan, type Runtime } from "@/runtime/context";
import type { Block, Props } from "@/lib/types";
import { mailApp } from "@/lib/email";
import type { BlockDef } from "../types";
import { premiumButton, shineClass, str } from "../shared";

// The page after sign-up: tells the fan where the email went, what to press,
// opens their mail app, and lets them fix a wrong address in one tap.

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

const SAMPLE = { email: "fan@gmail.com", name: "Sam" };

export const inbox: BlockDef = {
  type: "inbox",
  label: "Check your inbox",
  icon: Icon,
  group: "Action",
  styleDefaults: { align: "center", width: "narrow" },
  defaults: () => ({ title: "You're in", from: "", extraLabel: "", extraUrl: "" }),
  fields: [
    { key: "title", label: "Title", kind: "text", help: "Their first name is added if they gave it: \"You're in, Sam\"." },
    { key: "from", label: "Who the email is from", kind: "text", placeholder: "Your artist name", help: "So they know which email to look for." },
    { key: "extraLabel", label: "Extra button (optional)", kind: "text", placeholder: "While you wait: watch it on YouTube" },
    { key: "extraUrl", label: "Extra button link", kind: "url", placeholder: "https://..." },
  ],
  summary: (p) => str(p.title) || "Check your inbox",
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
        onExtra={() => rt.click(block.id)}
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
    const app = fan ? mailApp(fan.email) : null;
    const from = str(p.from).trim();
    const extraUrl = str(p.extraUrl);
    const extra = str(p.extraLabel) && /^https?:\/\//i.test(extraUrl);

    return (
      <div className="text-center">
        <span className={`mx-auto flex size-20 items-center justify-center rounded-full border border-[color-mix(in_srgb,var(--fb-accent)_70%,transparent)] bg-[radial-gradient(circle,color-mix(in_srgb,var(--fb-accent)_20%,transparent),transparent_70%)] text-[var(--fb-accent)] shadow-[0_0_32px_color-mix(in_srgb,var(--fb-accent)_30%,transparent)] ${live ? "fb-pop" : ""}`}>
          <MailCheck className="size-9" strokeWidth={1.5} aria-hidden />
        </span>
        <Title className={`mt-6 ${compact ? "text-[2rem]" : "text-[2.25rem]"} leading-tight font-bold tracking-tight text-balance`}>
          {str(p.title, "You're in")}
          {fan?.name ? `, ${fan.name}` : ""}
        </Title>
        <p className="mt-3 text-[17px] leading-snug text-balance text-[color-mix(in_srgb,var(--fb-text)_80%,transparent)]">
          {fan ? (
            <>
              We&apos;ve sent an email to
              {/* Its own line, so the address never splits at the dot. */}
              <strong className="block font-semibold [overflow-wrap:anywhere] text-[var(--fb-text)]">{fan.email}</strong>
            </>
          ) : (
            "We've sent you an email."
          )}
          <span className="mt-1 block">One tap and you&apos;re confirmed.</span>
        </p>

        <ol className="mt-7 space-y-2.5 text-left">
          {[from ? `Open the email from ${from}` : "Open the email from us", "Press the confirm button inside"].map((t, i) => (
            <li
              key={i}
              className="flex items-center gap-3.5 rounded-2xl border border-[color-mix(in_srgb,var(--fb-text)_8%,transparent)] bg-[color-mix(in_srgb,var(--fb-surface)_85%,transparent)] px-4 py-3.5 text-[15px] font-medium"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--fb-accent)_18%,transparent)] text-sm font-bold text-[var(--fb-accent)]">
                {i + 1}
              </span>
              {t}
            </li>
          ))}
        </ol>

        {app && (
          <a href={app.url} target="_blank" rel="noopener noreferrer" className={`${premiumButton} mt-7`}>
            {live && <span aria-hidden className={shineClass} />}
            <span className="relative">Open {app.name}</span>
            <ArrowUpRight className="relative size-5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
          </a>
        )}

        <p className="mt-5 text-sm text-[var(--fb-muted)]">Can&apos;t see it? Check your spam or Promotions folder.</p>
        {onChangeEmail && (
          <button
            type="button"
            onClick={onChangeEmail}
            className="mt-1 text-sm font-medium text-[var(--fb-text)] underline decoration-[color-mix(in_srgb,var(--fb-text)_35%,transparent)] underline-offset-4 hover:decoration-[var(--fb-accent)]"
          >
            Wrong email? Change it
          </button>
        )}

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

        {live && <p className="mt-6 text-xs text-[var(--fb-muted)]">Email sign-up isn&apos;t switched on yet, so no email was sent.</p>}
      </div>
    );
}
