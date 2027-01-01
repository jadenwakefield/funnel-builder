import { Page, PageHeader, Status } from "@/components/shell/page";
import { ThemeSwitch } from "@/components/shell/theme";
import { joined } from "@/lib/artist-os/joined";
import { LoadingState } from "@/components/shell/states";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { SenderForm } from "@/app/(app)/emails/SenderForm";
import { telegramConfig } from "@/lib/alerts/telegram";
import { stripeState } from "@/lib/connect/status";
import { myConnection, saveStripeStatus, type Connection } from "@/lib/connect/store";
import { accountStatus, platformStripe } from "@/lib/connect/stripe";
import { domains } from "@/lib/domains/run";
import { mainDomain, recordFor } from "@/lib/domains/domain";
import { lastUsed, myAddress } from "@/lib/funnels";
import { kitApi } from "@/lib/kit/api";
import { kitForms } from "@/lib/kit/run";
import { inboxDomain, sendsFrom } from "@/lib/mail/run";
import { mySender } from "@/lib/mail/store";
import { pageRoot, SITE_URL, withoutHttp } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { SignInEmail, SignOutButtons } from "./Account";
import { connectStripe, disconnectStripe } from "./actions";
import { DisconnectButton, GoButton } from "./Buttons";
import { DisconnectDomain, DomainSteps, LinkName, StartDomain } from "./Links";
import { ConnectedKit, ConnectKit } from "./Kit";
import { ConnectedPhone, ConnectPhone } from "./PhoneAlerts";

export const metadata: Metadata = { title: "Settings" };

// Everything an artist sets once, in one place. Sales go straight into their own
// Stripe account: the builder takes no cut. Printful comes next (docs/SPEC.md).

type Search = PageProps<"/settings">["searchParams"];

export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <Page>
      <PageHeader title="Settings" description="Things you set once: how you sign in, your links, your emails and your payments." />
      <div className="max-w-5xl space-y-6">
        <Suspense fallback={<LoadingState label="Loading your settings" />}>
          <Body searchParams={searchParams} />
        </Suspense>
      </div>
    </Page>
  );
}

const MESSAGES: Record<string, { text: string; bad?: boolean }> = {
  "email=changed": { text: "Your sign-in email has changed." },
  "stripe=connected": { text: "Stripe is connected. Your funnels can take payments into your own account." },
  "stripe=back": { text: "Thanks. Stripe still needs a few details before you can take payments." },
  "stripe=disconnected": { text: "Stripe is disconnected here. Your Stripe account and its money stay as they are." },
  "error=setup": { text: "Payments aren't set up on this builder yet. Try again later.", bad: true },
  "error=connect_off": { text: "Stripe Connect isn't switched on for this builder yet. Try again later.", bad: true },
  "error=stripe": { text: "Stripe didn't answer. Try again in a minute.", bad: true },
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Body({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const me = await myConnection();
  if (!me) redirect("/login");
  const row = await freshStatus(me.row);
  const state = stripeState(row);

  const said = (["error", "stripe", "email"] as const).find((k) => one(q[k]));
  const key = said ? `${said}=${one(q[said])}` : "";
  // "Thanks, needs details" makes no sense once it's connected.
  const msg = key === "stripe=back" && state === "connected" ? MESSAGES["stripe=connected"] : MESSAGES[key];

  return (
    <>
      {msg && (
        <p role="status" className={`mb-4 rounded-md px-3 py-2 text-sm ${msg.bad ? "bg-destructive/10 text-destructive" : "bg-ok/12 text-ok"}`}>
          {msg.text}
        </p>
      )}
      <div className="divide-y">
        <Section title="Account" about="How you get in to the builder. Fans never see this email.">
          <Card>
            <SignInEmail email={me.email ?? ""} waiting={me.newEmail ?? ""} />
          </Card>
          <Card>
            <SignOutButtons />
          </Card>
        </Section>

        <Section id="links" title="Your links" about="Where fans open your pages.">
          <Links />
        </Section>

        <Section title="Emails" about="What fans see when an email arrives from you.">
          <Emails />
        </Section>

        <Section title="Phone alerts" about="Know when someone joins or writes to you.">
          <PhoneAlerts artistId={me.userId} />
        </Section>

        <Section title="Payments" about="Every sale goes into your own account. The builder takes nothing.">
          <Payments state={state} account={row?.stripe_account_id ?? ""} />
        </Section>

        <Section title="Your fan list" about="It belongs to you. Take it with you any time.">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <a href="/api/fans" className={quiet}>
                Download as a spreadsheet
              </a>
              <Link href="/fans/upload" className={quiet}>
                Upload a list
              </Link>
            </div>
          </Card>
          <Suspense fallback={<Card>Loading Kit…</Card>}>
            <KitCard artistId={me.userId} />
          </Suspense>
        </Section>

        {/* From Artist OS, light or dark is chosen in Settings there, once for both. */}
        {!(await joined()) && (
          <Section title="Look" about="How the builder looks on this device.">
            <Card>
              <ThemeSwitch />
            </Card>
          </Section>
        )}

        <Section title="Coming soon" about="More of your own accounts to connect.">
          <Card>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <strong className="font-medium text-foreground">Printful:</strong> print and post your merch from your own store.
              </li>
            </ul>
          </Card>
        </Section>
      </div>
    </>
  );
}

const quiet = "rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-foreground/[0.045]";

// The name and what it's for on the left, what you can change on the right. Stacked on a phone.
function Section({ id, title, about, children }: { id?: string; title: string; about: string; children: ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-6 gap-3 py-8 first:pt-0 md:grid-cols-[14rem_1fr] md:gap-8">
      <div>
        <h2 className="text-[0.9375rem] font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 text-[0.8125rem] leading-5 text-muted-foreground">{about}</p>
      </div>
      <div className="min-w-0 space-y-3">{children}</div>
    </section>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-5 md:px-6">{children}</div>;
}

function CardTitle({ children, badge, warn }: { children: ReactNode; badge?: string | false; warn?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <h3 className="flex-1 text-sm font-semibold">{children}</h3>
      {badge && <Status tone={warn ? "warn" : "ok"}>{badge}</Status>}
    </div>
  );
}

// Where their pages are, and connecting a web address of their own (docs/ADDRESSES.md).
async function Links() {
  const db = await createClient();
  const address = await myAddress((await lastUsed()).artist);
  const [{ data: domain, error }, { data: links }] = await Promise.all([
    db.from("artist_domains").select("host, connected_at, working").maybeSingle(),
    db.from("artist_links").select("domain_code").maybeSingle(),
  ]);
  const on = !error && links ? domains() : null;
  const live = !!domain?.connected_at && domain.working;
  // Without their own address: what their links go back to.
  const usual = withoutHttp(pageRoot({ ...address, host: null }));
  return (
    <>
      <Card>
        {address.site || !address.handle ? (
          <p className="text-sm">
            Your links start with <strong className="break-all">{SITE_URL ? withoutHttp(SITE_URL) : usual}</strong>.
          </p>
        ) : (
          <LinkName handle={address.handle} before={usual.slice(0, -address.handle.length)} />
        )}
      </Card>
      <Card>
        <CardTitle badge={live ? "Connected" : !!domain && (domain.connected_at ? "Not working" : "One job left")} warn={!live}>
          Your own domain
        </CardTitle>
        {live ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              Fans see <strong className="break-all text-foreground">{domain.host}</strong> on all your pages. Your older links still work, and take them there.
            </p>
            <div className="mt-4">
              <DisconnectDomain host={domain.host} />
            </div>
          </>
        ) : on && domain && links ? (
          <DomainSteps key={domain.host} host={domain.host} main={mainDomain(domain.host)} record={recordFor(domain.host, links.domain_code, on.target)} lost={!!domain.connected_at} />
        ) : on ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              Put your own name on every page you share. If you have a website, it stays exactly as it is.
            </p>
            <StartDomain />
          </>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Using your own domain isn&apos;t switched on for this builder yet.</p>
        )}
      </Card>
    </>
  );
}

async function Emails() {
  const [{ sender, loginEmail }, last] = await Promise.all([mySender(), lastUsed()]);
  const from = sendsFrom();
  const inbox = inboxDomain();
  return (
    <>
      {sender?.paused_at && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          <strong>Your emails are paused.</strong> {sender.pause_reason ? `Why: ${sender.pause_reason}. ` : ""}Your fans and funnels are safe. We&apos;ll be in touch to sort it out.
        </p>
      )}
      <SenderForm sender={sender} suggestedName={last.artist} loginEmail={loginEmail} inboxDomain={inbox} />
      <p className="px-1 text-sm text-muted-foreground">
        {inbox ? (
          <Link href="/inbox" className="font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
            Open your Inbox
          </Link>
        ) : from ? (
          <>
            They&apos;re sent from <span className="font-medium break-all text-foreground">{from}</span>. That address is the same for everyone on this builder, so fans&apos; replies go to yours.
          </>
        ) : (
          "Emails aren't switched on for this builder yet, so nothing is sent."
        )}
      </p>
    </>
  );
}

function Payments({ state, account }: { state: ReturnType<typeof stripeState>; account: string }) {
  return (
    <Card>
      <CardTitle badge={state === "connected" ? "Connected" : state === "needs_details" && "Needs details"} warn={state === "needs_details"}>
        Stripe
      </CardTitle>
      {state === "none" && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">Take payments into your own Stripe account. Stripe charges its usual fee per payment.</p>
          <p className="mt-2 text-sm text-muted-foreground">Stripe opens its own sign-up pages. Already use Stripe? Sign in there with your usual login.</p>
          <form action={connectStripe} className="mt-4">
            <GoButton busy="Opening Stripe…">Connect Stripe</GoButton>
          </form>
        </>
      )}
      {state === "needs_details" && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">Stripe needs a few more details before you can take payments. It only takes a few minutes.</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <form action={connectStripe}>
              <GoButton busy="Opening Stripe…">Finish setting up</GoButton>
            </form>
            <form action={disconnectStripe}>
              <DisconnectButton />
            </form>
          </div>
        </>
      )}
      {state === "connected" && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">Payments from your funnels go into your own Stripe account. Refunds and payouts are in your Stripe Dashboard.</p>
          <p className="mt-1 text-xs break-all text-muted-foreground">Account {account}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <a href="https://dashboard.stripe.com/" target="_blank" rel="noopener" className={quiet}>
              Open Stripe
            </a>
            <form action={disconnectStripe}>
              <DisconnectButton />
            </form>
          </div>
        </>
      )}
    </Card>
  );
}

// A Telegram message each time a new fan joins (docs/ALERTS.md).
async function PhoneAlerts({ artistId }: { artistId: string }) {
  const { data, error } = await (await createClient()).from("phone_alerts").select("chat_name, connected_at").eq("artist_id", artistId).maybeSingle();
  // No table yet (database update 0017) or no bot: say so, and keep the rest of the page.
  const ready = !error && !!telegramConfig(process.env);
  const on = ready && !!data?.connected_at;
  return (
    <Card>
      <CardTitle badge={on && "Connected"}>Telegram</CardTitle>
      <p className="mt-2 text-sm text-muted-foreground">
        {on
          ? `New fans are sent to ${data.chat_name ? `${data.chat_name}'s` : "your"} Telegram as they join${inboxDomain() ? ", and you're told when someone writes to you" : ""}.`
          : "Get a Telegram message on your phone each time a new fan joins, with their name, email and city. It's free, and Telegram is a free app."}
      </p>
      {on ? <ConnectedPhone /> : ready ? <ConnectPhone /> : <p className="mt-2 text-sm text-muted-foreground">Phone alerts aren&apos;t switched on for this builder yet.</p>}
    </Card>
  );
}

// Their own Kit list, kept the same as their Fans list (docs/KIT.md).
async function KitCard({ artistId }: { artistId: string }) {
  if (!kitApi(process.env)) return null;
  const { data, error } = await (await createClient()).from("kit_links").select("account_name, everyone, forms, started_at, looked_at, problem").eq("artist_id", artistId).maybeSingle();
  if (error) return null; // no table yet (database update 0022)
  const forms = data ? await kitForms(artistId) : null;
  const badge = !data ? false : !data.started_at ? "One job left" : data.problem === "key" || data.problem === "access" ? "Not working" : "Connected";
  return (
    <Card>
      <CardTitle badge={badge} warn={badge !== "Connected"}>
        Kit
      </CardTitle>
      {!data ? <ConnectKit /> : <ConnectedKit link={data} forms={forms} />}
    </Card>
  );
}

// While Stripe still wants details, ask Stripe on each visit, so the page is
// right even if a webhook hasn't arrived (or isn't set up on this computer).
async function freshStatus(row: Connection | null): Promise<Connection | null> {
  if (!row?.stripe_account_id || row.stripe_charges_enabled) return row;
  const platform = platformStripe();
  if (!platform.ok) return row;
  try {
    const s = accountStatus(await platform.stripe.accounts.retrieve(row.stripe_account_id));
    if (s.chargesEnabled !== row.stripe_charges_enabled || s.detailsSubmitted !== row.stripe_details_submitted) {
      await saveStripeStatus(row.stripe_account_id, s);
    }
    return { ...row, stripe_charges_enabled: s.chargesEnabled, stripe_details_submitted: s.detailsSubmitted };
  } catch (e) {
    console.error(JSON.stringify({ scope: "connect", event: "status_failed", message: (e as Error).message }));
    return row;
  }
}
