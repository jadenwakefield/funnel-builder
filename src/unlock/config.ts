import "server-only";
import { dollarsToCents } from "./money";

// Every setting for the /unlock funnel comes from environment variables
// (.env.local here, Netlify's environment variables online). Nothing about
// the offers or keys is written in the code. See .env.example and
// docs/UNLOCK.md. Read on each request, so a change in Netlify applies after
// the next deploy without a code change.

export type UnlockConfig = {
  songTitle: string;
  artist: string;
  audioUrl: string;
  listenSeconds: number;
  gift: { name: string; url: string };
  tripwire: { syncVariantId: string; name: string; imageUrl: string; handlingCents: number };
  bump: { name: string; description: string; priceCents: number; url: string };
  oto: { name: string; description: string; priceCents: number; deliveryNote: string };
  stripe: { secretKey: string; publishableKey: string; webhookSecret: string; live: boolean };
  fulfilment: { provider: "printful" | "mock"; printfulToken: string; printfulStoreId: string; confirmOrders: boolean };
  kitApiKey: string;
  pixelId: string;
};

// What the browser may see before buying: no secret keys, and not the gift or
// bump download links (those are only sent once earned).
export type PublicConfig = Pick<UnlockConfig, "songTitle" | "artist" | "audioUrl" | "listenSeconds" | "tripwire" | "oto" | "pixelId"> & {
  giftName: string;
  bump: Omit<UnlockConfig["bump"], "url">;
  publishableKey: string;
};

const env = (name: string) => (process.env[name] ?? "").trim();
const httpsUrl = (v: string) => /^https:\/\/\S+$/.test(v);

export type ConfigResult = { ok: true; config: UnlockConfig } | { ok: false; problems: string[] };

export function readConfig(): ConfigResult {
  const problems: string[] = [];
  const need = (name: string, check?: (v: string) => boolean, why = "is missing") => {
    const v = env(name);
    if (!v) problems.push(`${name} is missing`);
    else if (check && !check(v)) problems.push(`${name} ${why}`);
    return v;
  };
  const price = (name: string, optional = false) => {
    const v = env(name);
    if (!v && optional) return 0;
    const c = dollarsToCents(v);
    if (c === null) problems.push(`${name} must be a price like 9 or 9.50`);
    return c ?? 0;
  };

  const secretKey = need("STRIPE_SECRET_KEY", (v) => /^(sk|rk)_(test|live)_/.test(v), "must start with sk_test_ or sk_live_");
  const publishableKey = need("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", (v) => /^pk_(test|live)_/.test(v), "must start with pk_test_ or pk_live_");
  const live = secretKey.includes("_live_");
  if (live !== publishableKey.includes("_live_")) problems.push("Stripe keys are mixed: one test, one live");
  // Live payments stay off until Jaden has tested and switches them on.
  if (live && env("UNLOCK_LIVE") !== "yes") problems.push("Live Stripe keys are set but UNLOCK_LIVE isn't 'yes'");

  const provider = env("UNLOCK_FULFILMENT") === "mock" ? "mock" : "printful";
  // The pretend printer is for testing only: never with real money.
  if (provider === "mock" && live) problems.push("UNLOCK_FULFILMENT=mock can't be used with live Stripe keys");
  const printfulToken = provider === "printful" ? need("PRINTFUL_API_TOKEN") : env("PRINTFUL_API_TOKEN");

  const listen = Number(env("UNLOCK_LISTEN_SECONDS") || "30");
  if (!Number.isInteger(listen) || listen < 5 || listen > 300) problems.push("UNLOCK_LISTEN_SECONDS must be a whole number from 5 to 300");

  const config: UnlockConfig = {
    songTitle: need("UNLOCK_SONG_TITLE"),
    artist: env("UNLOCK_ARTIST") || "Jaden Wakefield",
    audioUrl: need("UNLOCK_AUDIO_SNIPPET_URL", httpsUrl, "must be an https:// link"),
    listenSeconds: listen,
    gift: { name: need("UNLOCK_FREE_GIFT_NAME"), url: need("UNLOCK_FREE_GIFT_URL", httpsUrl, "must be an https:// link") },
    tripwire: {
      syncVariantId: need("UNLOCK_TRIPWIRE_SYNC_VARIANT_ID", (v) => /^\d{1,15}$/.test(v), "must be the number of a Printful store variant"),
      name: need("UNLOCK_TRIPWIRE_NAME"),
      imageUrl: env("UNLOCK_TRIPWIRE_IMAGE_URL"),
      handlingCents: price("UNLOCK_HANDLING_PRICE", true),
    },
    bump: {
      name: need("UNLOCK_BUMP_NAME"),
      description: env("UNLOCK_BUMP_DESCRIPTION"),
      priceCents: price("UNLOCK_BUMP_PRICE"),
      url: need("UNLOCK_BUMP_URL", httpsUrl, "must be an https:// link"),
    },
    oto: {
      name: need("UNLOCK_OTO_NAME"),
      description: env("UNLOCK_OTO_DESCRIPTION"),
      priceCents: price("UNLOCK_OTO_PRICE"),
      deliveryNote: env("UNLOCK_OTO_DELIVERY_NOTE") || "Jaden will email you within 2 days to get started.",
    },
    stripe: { secretKey, publishableKey, webhookSecret: env("STRIPE_WEBHOOK_SECRET"), live },
    fulfilment: {
      provider,
      printfulToken,
      printfulStoreId: env("PRINTFUL_STORE_ID"),
      // Drafts unless asked: a draft costs nothing and isn't printed.
      confirmOrders: env("PRINTFUL_CONFIRM_ORDERS") === "yes",
    },
    kitApiKey: env("KIT_API_KEY"),
    pixelId: env("NEXT_PUBLIC_META_PIXEL_ID"),
  };

  if (config.bump.priceCents < 50) problems.push("UNLOCK_BUMP_PRICE must be at least 0.50 (Stripe's minimum)");
  if (config.oto.priceCents < 50) problems.push("UNLOCK_OTO_PRICE must be at least 0.50 (Stripe's minimum)");
  if (config.tripwire.imageUrl && !httpsUrl(config.tripwire.imageUrl)) problems.push("UNLOCK_TRIPWIRE_IMAGE_URL must be an https:// link");

  return problems.length ? { ok: false, problems } : { ok: true, config };
}

export function publicConfig(c: UnlockConfig): PublicConfig {
  return {
    songTitle: c.songTitle,
    artist: c.artist,
    audioUrl: c.audioUrl,
    listenSeconds: c.listenSeconds,
    giftName: c.gift.name,
    tripwire: c.tripwire,
    bump: { name: c.bump.name, description: c.bump.description, priceCents: c.bump.priceCents },
    oto: c.oto,
    pixelId: c.pixelId,
    publishableKey: c.stripe.publishableKey,
  };
}

// For pages and routes: the config, or null after logging what's wrong (the
// names only, never values) so it shows in Netlify's function logs.
export function getConfig(): UnlockConfig | null {
  const r = readConfig();
  if (r.ok) return r.config;
  console.error(JSON.stringify({ scope: "unlock", event: "config_incomplete", problems: r.problems }));
  return null;
}
