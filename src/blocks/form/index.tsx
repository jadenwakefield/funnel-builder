import { ArrowRight, Check, Mail as Icon, Mail, MapPin, Phone, User, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Markdown } from "@/lib/markdown";
import { useRuntime } from "@/runtime/context";
import type { BlockDef } from "../types";
import { bool, premiumButton, shineClass, str } from "../shared";
import type { Block } from "@/lib/types";
import { suggestEmail } from "@/lib/email";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Tall, soft fields with an icon; the edge turns gold and glows on focus.
const field =
  "w-full min-h-14 rounded-2xl border border-[color-mix(in_srgb,var(--fb-text)_12%,transparent)] bg-[color-mix(in_srgb,var(--fb-bg)_70%,transparent)] py-3 pr-4 pl-12 text-base text-[var(--fb-text)] shadow-[inset_0_1px_2px_rgb(0_0_0/0.35)] outline-none transition placeholder:text-[color-mix(in_srgb,var(--fb-muted)_85%,transparent)] focus:border-[color-mix(in_srgb,var(--fb-accent)_75%,transparent)] focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--fb-accent)_15%,transparent)]";

function Field({ icon: I, children }: { icon: typeof Mail; children: ReactNode }) {
  return (
    <span className="relative block">
      <I className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-[var(--fb-muted)]" strokeWidth={1.7} aria-hidden />
      {children}
    </span>
  );
}

function FormBody({ block, onDone }: { block: Block; onDone?: () => void }) {
  const rt = useRuntime();
  const p = block.props;
  const id = useId();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  // A likely typo in the email ("gmial.com"). Shown once; sending again keeps theirs.
  const [hint, setHint] = useState<{ from: string; to: string } | null>(null);
  const email = useRef<HTMLInputElement>(null);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (rt.mode !== "live") return;
    const data = new FormData(e.currentTarget);
    if (str(data.get("company") as string)) return; // honeypot: bots fill hidden fields
    const typed = str(data.get("email") as string).trim();
    if (!EMAIL.test(typed)) return setError("Enter a real email address.");
    const fix = suggestEmail(typed);
    if (fix && hint?.from !== typed) {
      setError("");
      return setHint({ from: typed, to: fix });
    }
    // "notice" mode: the line under the button says pressing it means yes to emails.
    if (p.consentMode !== "notice" && data.get("consent") !== "on") return setError("Tick the box to say you want emails.");
    setError("");
    setHint(null);
    // Version 1c sends this to the server (double opt-in email). The preview sends nothing.
    rt.join({ email: typed, name: str(data.get("name") as string).trim() });
    if (p.after === "step" && str(p.afterStep)) {
      onDone?.();
      rt.goToStep(str(p.afterStep));
    } else {
      setDone(true);
    }
  };

  if (done) {
    return (
      <div className="py-4 text-center" role="status">
        <span className="fb-pop mx-auto flex size-16 items-center justify-center rounded-full border border-[color-mix(in_srgb,var(--fb-accent)_70%,transparent)] bg-[radial-gradient(circle,color-mix(in_srgb,var(--fb-accent)_20%,transparent),transparent_70%)] text-[var(--fb-accent)] shadow-[0_0_24px_color-mix(in_srgb,var(--fb-accent)_30%,transparent)]">
          <Check className="size-8" strokeWidth={2} aria-hidden />
        </span>
        <Markdown text={str(p.successMessage, "Check your inbox to confirm.")} className="mt-4 text-lg" />
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 text-left">
      {(str(p.heading) || str(p.intro)) && (
        <div className="mb-2 text-center">
          {str(p.heading) && <p className="text-[1.6rem] leading-tight font-bold tracking-tight text-balance">{str(p.heading)}</p>}
          {str(p.intro) && <p className="mt-2 text-[15px] leading-snug text-balance text-[var(--fb-muted)]">{str(p.intro)}</p>}
        </div>
      )}
      {bool(p.askName) && (
        <Field icon={User}>
          <input
            name="name"
            autoComplete="given-name"
            autoCapitalize="words"
            enterKeyHint="next"
            defaultValue={rt.state.fan?.name}
            placeholder="First name"
            aria-label="First name"
            className={field}
          />
        </Field>
      )}
      <Field icon={Mail}>
        <input
          ref={email}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          required
          defaultValue={rt.state.fan?.email}
          onChange={() => hint && setHint(null)}
          placeholder="Email"
          aria-label="Email"
          className={field}
        />
      </Field>
      {hint && (
        <p role="alert" className="-mt-1 px-1 text-sm text-[color-mix(in_srgb,var(--fb-text)_80%,transparent)]">
          Did you mean{" "}
          <button
            type="button"
            onClick={() => {
              if (email.current) email.current.value = hint.to;
              setHint(null);
            }}
            className="font-semibold text-[var(--fb-accent)] underline underline-offset-2"
          >
            {hint.to}
          </button>
          ? If not, press the button again.
        </p>
      )}
      {bool(p.askPhone) && (
        <Field icon={Phone}>
          <input name="phone" type="tel" autoComplete="tel" placeholder="Mobile" aria-label="Mobile" className={field} />
        </Field>
      )}
      {bool(p.askCity) && (
        <Field icon={MapPin}>
          <input name="city" autoComplete="address-level2" placeholder="City" aria-label="City" className={field} />
        </Field>
      )}
      {/* Honeypot: hidden from people, filled by bots. */}
      <input name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      {p.consentMode !== "notice" && (
      <label htmlFor={`${id}-consent`} className="mt-1 flex cursor-pointer items-start gap-3 text-sm leading-snug text-[color-mix(in_srgb,var(--fb-text)_75%,transparent)]">
        {/* Never pre-ticked (Spam Act 2003). */}
        <span className="relative mt-px flex size-5 shrink-0">
          <input
            id={`${id}-consent`}
            name="consent"
            type="checkbox"
            className="peer size-5 cursor-pointer appearance-none rounded-md border border-[color-mix(in_srgb,var(--fb-text)_35%,transparent)] transition checked:border-[var(--fb-accent)] checked:bg-[var(--fb-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fb-accent)]"
          />
          <Check className="pointer-events-none absolute inset-0 m-auto size-3.5 text-[var(--fb-accent-text)] opacity-0 peer-checked:opacity-100" strokeWidth={3} aria-hidden />
        </span>
        <span>{str(p.consentText)}</span>
      </label>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-[rgb(248_113_113/0.12)] px-3 py-2 text-sm font-medium text-[#fca5a5]">
          {error}
        </p>
      )}
      <button type="submit" className={`${premiumButton} mt-2`}>
        {rt.mode === "live" && <span aria-hidden className={shineClass} />}
        <span className="relative">{str(p.buttonLabel, "Send it to me")}</span>
        <ArrowRight className="relative size-5 transition-transform group-hover:translate-x-1" aria-hidden />
      </button>
      {/* Right under the button, so they read it before pressing (Spam Act: clear, express consent). */}
      {p.consentMode === "notice" && (
        <p className="px-2 text-center text-[13px] leading-snug text-[color-mix(in_srgb,var(--fb-text)_70%,transparent)]">{str(p.consentText)}</p>
      )}
      {rt.mode === "live" && (
        <p className="text-center text-xs text-[var(--fb-muted)]">
          {rt.isPreview ? "Preview: nothing is sent yet." : "Email sign-up isn't switched on yet, so nothing is sent."}
        </p>
      )}
    </form>
  );
}

// The pop-up: a sheet that rises from the bottom on phones and sits in the
// middle on bigger screens. Escape, the close button or a tap outside closes it.
function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  // The page re-renders four times a second (the unlock clock), so keep the
  // latest onClose in a ref and run the open/close setup only once.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div
      className="fb-fade fixed inset-0 z-50 flex items-end justify-center bg-[rgb(0_0_0/0.65)] backdrop-blur-md @md:items-center @md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sign up"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panel}
        tabIndex={-1}
        className="fb-sheet relative w-full max-w-md rounded-t-[2rem] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--fb-accent)_60%,transparent),color-mix(in_srgb,var(--fb-text)_6%,transparent)_35%)] pt-px shadow-[0_-20px_60px_-10px_color-mix(in_srgb,var(--fb-accent)_25%,transparent)] outline-none @md:rounded-[2rem] @md:p-px"
      >
        <div className="relative max-h-[90dvh] overflow-y-auto rounded-t-[calc(2rem-1px)] bg-[radial-gradient(120%_60%_at_50%_0%,color-mix(in_srgb,var(--fb-accent)_14%,var(--fb-surface)),var(--fb-surface)_65%)] px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[var(--fb-text)] @md:rounded-[calc(2rem-1px)]">
          <span aria-hidden className="mx-auto mb-4 block h-1 w-10 rounded-full bg-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] @md:hidden" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 right-4 flex size-9 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--fb-text)_8%,transparent)] text-[var(--fb-muted)] transition hover:bg-[color-mix(in_srgb,var(--fb-text)_14%,transparent)] hover:text-[var(--fb-text)]"
          >
            <X className="size-4.5" />
          </button>
          <span className="mx-auto mt-3 mb-4 flex size-14 items-center justify-center rounded-full border border-[color-mix(in_srgb,var(--fb-accent)_70%,transparent)] bg-[radial-gradient(circle,color-mix(in_srgb,var(--fb-accent)_18%,transparent),transparent_70%)] text-[var(--fb-accent)] shadow-[0_0_24px_color-mix(in_srgb,var(--fb-accent)_25%,transparent)]">
            <Mail className="size-6" strokeWidth={1.6} aria-hidden />
          </span>
          {children}
        </div>
      </div>
    </div>
  );
}

export const form: BlockDef = {
  type: "form",
  label: "Email form",
  icon: Icon,
  group: "Action",
  defaults: () => ({
    heading: "Where should we send it?",
    intro: "",
    askName: true,
    askPhone: false,
    askCity: false,
    buttonLabel: "Send it to me",
    consentMode: "checkbox",
    consentText: "Yes, email me. I can unsubscribe any time.",
    display: "inline",
    after: "message",
    successMessage: "Nearly there. Check your inbox and press the button in our email to confirm.",
    afterStep: "",
    gift: "",
  }),
  fields: [
    { key: "heading", label: "Heading (optional)", kind: "text" },
    { key: "intro", label: "Line under the heading (optional)", kind: "textarea", rows: 2 },
    { key: "askName", label: "Ask for first name", kind: "toggle" },
    { key: "askPhone", label: "Ask for mobile", kind: "toggle" },
    { key: "askCity", label: "Ask for city", kind: "toggle" },
    { key: "buttonLabel", label: "Button label", kind: "text" },
    {
      key: "consentMode",
      label: "How they say yes to emails",
      kind: "select",
      options: [
        { value: "checkbox", label: "A tick box they tick" },
        { value: "notice", label: "Pressing the button (one less step)" },
      ],
    },
    {
      key: "consentText",
      label: "Consent text",
      kind: "textarea",
      rows: 2,
      help: "Say who will email them and that they can unsubscribe. With \"pressing the button\", it shows right under the button, so say that joining means emails: \"By joining, you agree to get emails from …\". A tick box is never ticked for them.",
    },
    {
      key: "display",
      label: "Show the form",
      kind: "select",
      options: [
        { value: "inline", label: "On the page" },
        { value: "popup", label: "As a pop-up (opened by a button)" },
      ],
    },
    {
      key: "after",
      label: "After they send it",
      kind: "select",
      options: [
        { value: "message", label: "Show a message" },
        { value: "step", label: "Go to a step" },
      ],
    },
    { key: "successMessage", label: "Message", kind: "textarea", rows: 3, showIf: (p) => p.after !== "step" },
    { key: "afterStep", label: "Step", kind: "step", showIf: (p) => p.after === "step" },
    {
      key: "gift",
      label: "Gift to send (optional)",
      kind: "url",
      placeholder: "https://... (a file or link)",
      help: "Sent once they confirm their email. File uploads come in version 1b.",
    },
  ],
  summary: (p) => (p.display === "popup" ? "Pop-up form" : str(p.heading) || "Email form"),
  Render: function FormRender({ block }) {
    const rt = useRuntime();
    const { openForm } = rt;
    if (block.props.display !== "popup") return <FormBody block={block} />;

    if (rt.mode === "editor") {
      return (
        <div className="rounded-[var(--fb-radius)] border-2 border-dashed border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] p-4">
          <p className="mb-3 text-xs font-semibold tracking-wide text-[var(--fb-muted)] uppercase">Pop-up form · opens from a button</p>
          <FormBody block={block} />
        </div>
      );
    }
    if (rt.openFormId !== block.id) return null;
    return (
      <Sheet onClose={() => openForm(null)}>
        <FormBody block={block} onDone={() => openForm(null)} />
      </Sheet>
    );
  },
};
