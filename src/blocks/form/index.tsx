import { Mail as Icon, X } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Markdown } from "@/lib/markdown";
import { useRuntime } from "@/runtime/context";
import type { BlockDef } from "../types";
import { bool, str, themedButton, themedInput } from "../shared";
import type { Block } from "@/lib/types";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function FormBody({ block, onDone }: { block: Block; onDone?: () => void }) {
  const rt = useRuntime();
  const p = block.props;
  const id = useId();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (rt.mode !== "live") return;
    const data = new FormData(e.currentTarget);
    if (str(data.get("company") as string)) return; // honeypot: bots fill hidden fields
    const email = str(data.get("email") as string).trim();
    if (!EMAIL.test(email)) return setError("Enter a real email address.");
    if (data.get("consent") !== "on") return setError("Tick the box to say you want emails.");
    setError("");
    // Version 1c sends this to the server (double opt-in email). The preview sends nothing.
    rt.join();
    if (p.after === "step" && str(p.afterStep)) {
      onDone?.();
      rt.goToStep(str(p.afterStep));
    } else {
      setDone(true);
    }
  };

  if (done) {
    return (
      <div className="rounded-[var(--fb-radius)] bg-[var(--fb-surface)] p-6 text-center" role="status">
        <Markdown text={str(p.successMessage, "Check your inbox to confirm.")} className="text-base" />
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 text-left">
      {str(p.heading) && <p className="text-xl font-bold font-[family-name:var(--fb-heading-font)]">{str(p.heading)}</p>}
      {bool(p.askName) && (
        <input name="name" autoComplete="given-name" placeholder="First name" aria-label="First name" className={themedInput} />
      )}
      <input
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        required
        placeholder="Email"
        aria-label="Email"
        className={themedInput}
      />
      {bool(p.askPhone) && <input name="phone" type="tel" autoComplete="tel" placeholder="Mobile" aria-label="Mobile" className={themedInput} />}
      {bool(p.askCity) && <input name="city" autoComplete="address-level2" placeholder="City" aria-label="City" className={themedInput} />}
      {/* Honeypot: hidden from people, filled by bots. */}
      <input name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      <label htmlFor={`${id}-consent`} className="flex cursor-pointer items-start gap-3 text-sm text-[var(--fb-muted)]">
        {/* Never pre-ticked (Spam Act 2003). */}
        <input id={`${id}-consent`} name="consent" type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--fb-accent)]" />
        <span>{str(p.consentText)}</span>
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {error}
        </p>
      )}
      <button type="submit" className={`${themedButton} w-full`}>
        {str(p.buttonLabel, "Send it to me")}
      </button>
      {rt.mode === "live" && (
        <p className="text-center text-xs text-[var(--fb-muted)]">
          {rt.isPreview ? "Preview: nothing is sent yet." : "Email sign-up isn't switched on yet, so nothing is sent."}
        </p>
      )}
    </form>
  );
}

export const form: BlockDef = {
  type: "form",
  label: "Email form",
  icon: Icon,
  group: "Action",
  defaults: () => ({
    heading: "Where should we send it?",
    askName: true,
    askPhone: false,
    askCity: false,
    buttonLabel: "Send it to me",
    consentText: "Yes, email me. I can unsubscribe any time.",
    display: "inline",
    after: "message",
    successMessage: "Nearly there. Check your inbox and press the button in our email to confirm.",
    afterStep: "",
    gift: "",
  }),
  fields: [
    { key: "heading", label: "Heading (optional)", kind: "text" },
    { key: "askName", label: "Ask for first name", kind: "toggle" },
    { key: "askPhone", label: "Ask for mobile", kind: "toggle" },
    { key: "askCity", label: "Ask for city", kind: "toggle" },
    { key: "buttonLabel", label: "Button label", kind: "text" },
    { key: "consentText", label: "Consent box text", kind: "textarea", rows: 2, help: "Say who will email them and that they can unsubscribe. The box is never ticked for them." },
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
    const close = () => rt.openForm(null);
    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 @md:items-center @md:p-4"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.target === e.currentTarget && close()}
      >
        <div className="relative w-full max-w-md rounded-t-[var(--fb-radius)] bg-[var(--fb-bg)] p-6 pt-12 text-[var(--fb-text)] shadow-xl @md:rounded-[var(--fb-radius)]">
          <button type="button" onClick={close} aria-label="Close" className="absolute top-3 right-3 rounded-full p-2 hover:bg-[var(--fb-surface)]">
            <X className="size-5" />
          </button>
          <FormBody block={block} onDone={close} />
        </div>
      </div>
    );
  },
};
