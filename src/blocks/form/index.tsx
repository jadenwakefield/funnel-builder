import { ArrowRight, Check, Download, Loader2, Mail as Icon, Mail, MapPin, Phone, User, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Markdown } from "@/lib/markdown";
import { onTheList, useRuntime, type Fan } from "@/runtime/context";
import { Overlay } from "@/runtime/Overlay";
import type { BlockDef } from "../types";
import { bool, premiumButton, shineClass, str } from "../shared";
import type { Block } from "@/lib/types";
import { suggestEmail } from "@/lib/email";
import { WELCOME, WELCOME_PLAIN } from "@/lib/mail/welcome";
import { cleanPhone, CONSENT, consentLine, EMAIL } from "@/lib/consent";
import { apiUrl } from "@/lib/site";
import { cameFrom } from "@/runtime/useTrackView";
import { PhoneField } from "./PhoneField";
import { track as tellMeta } from "@/unlock/ui/Pixel";

const MUSIC = "I make music too";
const THANKS = "You're in. Thanks for joining.";
// Forms made before single opt-in say "check your inbox to confirm".
const thanks = (v: unknown) => (!str(v).trim() || /inbox|confirm/i.test(str(v)) ? THANKS : str(v));

// The form's download, shown once the fan has joined.
export function GiftButton({ url }: { url?: string | null }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={`${premiumButton} mt-6`}>
      <span aria-hidden className={shineClass} />
      <Download className="relative size-5" aria-hidden />
      <span className="relative">Get your download</span>
    </a>
  );
}

// Shown only when joining really sent an email. New senders often land in junk.
export function MailedNote({ fan }: { fan: Fan | null }) {
  if (!fan?.mailed) return null;
  return (
    <p className="mt-5 text-sm leading-snug text-balance text-[color-mix(in_srgb,var(--fb-text)_80%,transparent)]">
      An email is on its way. Can&apos;t see it? Check your junk folder and mark it as not junk.
    </p>
  );
}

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

// inCard: drawn inside the Reward card. Sending it stays on the page and the
// card shows "You're in" (onDone), so the video above keeps playing.
export function FormBody({ block, onDone, inCard }: { block: Block; onDone?: () => void; inCard?: boolean }) {
  const rt = useRuntime();
  const p = block.props;
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);
  // A likely typo in the email ("gmial.com"). Shown once; sending again keeps theirs.
  const [hint, setHint] = useState<{ from: string; to: string } | null>(null);
  const email = useRef<HTMLInputElement>(null);

  // Stats: a pop-up or card form counts as opened when it shows, one on the
  // page when they start filling it in.
  const { formSeen } = rt;
  const opens = p.display === "popup" || p.display === "card";
  useEffect(() => {
    if (opens) formSeen(block.id);
  }, [opens, formSeen, block.id]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (rt.mode !== "live" || sending) return;
    const data = new FormData(e.currentTarget);
    if (str(data.get("company") as string)) return; // honeypot: bots fill hidden fields
    const typed = str(data.get("email") as string).trim();
    if (!EMAIL.test(typed)) return setError("Enter a real email address.");
    const fix = suggestEmail(typed);
    if (fix && hint?.from !== typed) {
      setError("");
      return setHint({ from: typed, to: fix });
    }
    const rang = str(data.get("phone") as string).trim();
    const country = p.askPhone && p.phoneCountry ? str(data.get("country") as string) : "";
    let phone: string | null;
    if (p.phoneCountry && rang) {
      const rules = await import("@/lib/phone").catch(() => null);
      if (!rules) return setError("No connection. Check your internet and try again.");
      const mobile = rules.readMobile(rang, country);
      if (!mobile && !country && !/^(\+|00)/.test(rang)) return setError("Pick your country so your mobile number works, or leave the mobile empty.");
      if (!mobile) return setError("That mobile number doesn't look right for the country above it. Check both, or leave the mobile empty.");
      phone = mobile.phone;
    } else phone = cleanPhone(rang);
    if (phone === null) return setError("Check your mobile number, or leave it empty.");
    setError("");
    setHint(null);
    const name = str(data.get("name") as string).trim();
    // Single opt-in: pressing the button is the yes, so they're saved now.
    // The artist's preview saves nothing.
    let fan: Fan = { email: typed.toLowerCase(), name, phone, mailed: rt.isPreview && p.welcome !== false };
    if (!rt.isPreview) {
      setSending(true);
      try {
        const res = await fetch(apiUrl("/api/join"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            funnel: rt.funnel.id,
            slug: rt.funnel.slug,
            stepId: rt.step.id,
            formId: block.id,
            version: rt.version,
            email: typed,
            name,
            phone,
            ...(country ? { country } : {}),
            city: str(data.get("city") as string),
            replaces: rt.state.fan?.token,
            ...(data.has("music") ? { music: true, from: cameFrom(rt.funnel.id) } : {}),
          }),
        });
        const json = (await res.json().catch(() => null)) as { token?: string; gift?: string | null; mailed?: boolean; error?: string } | null;
        if (!res.ok) throw new Error(json?.error ?? "Couldn't save that. Try again.");
        // Joining again doesn't send a second email, but they may still be looking for the first.
        const before = rt.state.fan;
        fan = { ...fan, token: json?.token, gift: json?.gift, mailed: json?.mailed || (before?.email === fan.email && before.mailed) };
        // A sign-up from an ad. Nothing about the fan is sent.
        if (rt.funnel.theme.pixelId) tellMeta("Lead");
      } catch (err) {
        setSending(false);
        return setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "No connection. Check your internet and try again.");
      }
      setSending(false);
    }
    rt.join(fan, block.id);
    if (inCard) {
      onDone?.();
    } else if (p.after === "step" && str(p.afterStep)) {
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
        <Markdown text={thanks(p.successMessage)} className="mt-4 text-lg" />
        <GiftButton url={rt.state.fan?.gift} />
        <MailedNote fan={rt.state.fan} />
      </div>
    );
  }

  // Fans from an email are on the list already. Hidden until we know who this is, so it never flashes up.
  if (rt.mode === "live" && bool(p.newOnly) && (rt.fan.knowing || onTheList(rt))) return null;

  return (
    <form onSubmit={onSubmit} onFocus={() => formSeen(block.id)} noValidate className="flex flex-col gap-3 text-left">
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
      {bool(p.askPhone) && bool(p.phoneCountry) && <PhoneField field={field} defaultValue={rt.state.fan?.phone} guess={rt.mode === "live"} />}
      {bool(p.askPhone) && !bool(p.phoneCountry) && (
        <Field icon={Phone}>
          <input name="phone" type="tel" autoComplete="tel" inputMode="tel" defaultValue={rt.state.fan?.phone} placeholder="Mobile (optional)" aria-label="Mobile (optional)" className={field} />
        </Field>
      )}
      {bool(p.askCity) && (
        <Field icon={MapPin}>
          <input name="city" autoComplete="address-level2" placeholder="City" aria-label="City" className={field} />
        </Field>
      )}
      {bool(p.askMusic) && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 px-1 text-[15px]">
          <input name="music" type="checkbox" className="size-5 shrink-0 accent-[var(--fb-accent)]" />
          <span>{str(p.musicLabel).trim() || MUSIC}</span>
        </label>
      )}
      {/* Honeypot: hidden from people, filled by bots. */}
      <input name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      {error && (
        <p role="alert" className="rounded-xl bg-[rgb(248_113_113/0.12)] px-3 py-2 text-sm font-medium text-[color-mix(in_srgb,#ef4444_60%,var(--fb-text))]">
          {error}
        </p>
      )}
      <button type="submit" disabled={sending} aria-busy={sending} className={`${premiumButton} mt-2 disabled:cursor-wait`}>
        {rt.mode === "live" && !sending && <span aria-hidden className={shineClass} />}
        <span className="relative">{sending ? "Joining…" : str(p.buttonLabel, "Send it to me")}</span>
        {sending ? (
          <Loader2 className="relative size-5 animate-spin" aria-hidden />
        ) : (
          <ArrowRight className="relative size-5 transition-transform group-hover:translate-x-1" aria-hidden />
        )}
      </button>
      {/* No tick box: pressing the button is the yes. This line sits right under
          it, so they read it before pressing (Spam Act 2003: clear, express consent).
          Single opt-in: no confirm email. The server saves this same line. */}
      <p className="px-2 text-center text-[13px] leading-snug text-[color-mix(in_srgb,var(--fb-text)_70%,transparent)]">{consentLine(p)}</p>
      {rt.mode === "live" && rt.isPreview && <p className="text-center text-xs text-[var(--fb-muted)]">Preview: nothing is saved.</p>}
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
    <Overlay>
    <div className="fb-fade @container fixed inset-0 z-50 bg-[rgb(0_0_0/0.65)] backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Sign up">
    <div className="flex size-full items-end justify-center @md:items-center @md:p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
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
    </div>
    </Overlay>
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
    phoneCountry: true,
    askCity: false,
    askMusic: false,
    musicLabel: MUSIC,
    buttonLabel: "Send it to me",
    consentText: CONSENT,
    display: "inline",
    newOnly: false,
    after: "message",
    successMessage: THANKS,
    afterStep: "",
    gift: "",
    welcome: true,
    welcomeSubject: "",
    welcomeBody: "",
  }),
  fields: [
    { key: "heading", label: "Heading (optional)", kind: "text" },
    { key: "intro", label: "Line under the heading (optional)", kind: "textarea", rows: 2 },
    { key: "newOnly", label: "Hide it from fans on your list", kind: "toggle", help: "Fans who joined before, or come from one of your emails, don't see it." },
    { key: "askName", label: "Ask for first name", kind: "toggle" },
    { key: "askPhone", label: "Ask for mobile (optional for fans)", kind: "toggle", help: "Adds \"If you add your mobile, you agree to get texts too.\" to the consent line, unless yours already mentions texts." },
    { key: "phoneCountry", label: "Ask for country, above the mobile", kind: "toggle", showIf: (p) => p.askPhone === true, help: "Saves the full number, like +61400123456, so you can text fans anywhere." },
    { key: "askCity", label: "Ask for city", kind: "toggle" },
    { key: "askMusic", label: "Ask if they make music", kind: "toggle", help: "Adds a tick box, never ticked for them. Fans who tick it are marked on your Fans list and counted in Stats." },
    { key: "musicLabel", label: "Words beside the tick box", kind: "text", placeholder: MUSIC, showIf: (p) => p.askMusic === true },
    { key: "buttonLabel", label: "Button label", kind: "text" },
    {
      key: "consentText",
      label: "Consent text",
      kind: "textarea",
      rows: 2,
      help: "Shows right under the button. Say that joining means emails, who they're from, and that they can unsubscribe.",
    },
    {
      key: "display",
      label: "Show the form",
      kind: "select",
      options: [
        { value: "inline", label: "On the page" },
        { value: "popup", label: "As a pop-up (opened by a button)" },
        { value: "card", label: "Inside the Reward card (the page never changes)" },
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
      help: "Shown as a download button as soon as they join. It's kept off the page until then.",
    },
    {
      key: "welcome",
      label: "Email them when they join",
      kind: "toggle",
      onIfUnset: true,
      help: "Sends a welcome email straight away, with the gift as a button. Set who it's from on the Emails page first. If this funnel's email sequence is on (Emails, at the top), its first email goes instead.",
    },
    { key: "welcomeSubject", label: "Email subject", kind: "text", placeholder: `${WELCOME.subject}`, showIf: (p) => p.welcome !== false, help: `Leave empty for "${WELCOME.subject}" (or "${WELCOME_PLAIN.subject}" with no gift).` },
    {
      key: "welcomeBody",
      label: "Email words",
      kind: "textarea",
      rows: 7,
      placeholder: WELCOME.body,
      showIf: (p) => p.welcome !== false,
      help: "{name} becomes their first name. Leave empty to send the words shown here.",
    },
  ],
  summary: (p) => (p.display === "popup" ? "Pop-up form" : p.display === "card" ? "Form in the Reward card" : str(p.heading) || "Email form"),
  Render: function FormRender({ block }) {
    const rt = useRuntime();
    const { openForm } = rt;
    const display = block.props.display;
    if (display !== "popup" && display !== "card") return <FormBody block={block} />;

    if (rt.mode === "editor") {
      if (rt.still) return null;
      return (
        <div className="rounded-[var(--fb-radius)] border-2 border-dashed border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] p-4">
          <p className="mb-3 text-center text-xs font-medium text-[var(--fb-muted)]">
            {display === "card" ? "Fans see this inside the Reward card, once they press its button" : "This pops up when fans press its button"}
          </p>
          <FormBody block={block} />
        </div>
      );
    }
    // The Reward card draws this form itself.
    if (display === "card" || rt.openFormId !== block.id) return null;
    return (
      <Sheet onClose={() => openForm(null)}>
        <FormBody block={block} onDone={() => openForm(null)} />
      </Sheet>
    );
  },
};
