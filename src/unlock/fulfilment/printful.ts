import "server-only";
import { rateToCents } from "../money";
import type { FulfilmentItem, FulfilmentOrder, FulfilmentProvider, Recipient, ShippingQuote } from "./types";

// Printful API v1 (https://developers.printful.com/docs/). v1 because store
// ("sync") variants aren't in v2 yet. Bearer private token; X-PF-Store-Id only
// when the token covers several stores. Responses: { code, result } or
// { code, result, error: { reason, message } }.

const BASE = "https://api.printful.com";

// Printful wants a state code for these countries only.
const STATE_COUNTRIES = new Set(["US", "AU", "CA"]);

export class PrintfulError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Opts = { token: string; storeId: string; confirm: boolean };

export function printful(opts: Opts): FulfilmentProvider {
  async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const res = await fetch(BASE + path, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${opts.token}`,
        "Content-Type": "application/json",
        ...(opts.storeId ? { "X-PF-Store-Id": opts.storeId } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as { code?: number; result?: unknown; error?: { message?: string } } | null;
    if (!res.ok || !json || (typeof json.code === "number" && json.code >= 300)) {
      const msg = json?.error?.message || (typeof json?.result === "string" ? json.result : "") || `HTTP ${res.status}`;
      throw new PrintfulError(`Printful: ${msg}`, res.status);
    }
    return json.result as T;
  }

  // Shipping rates take catalog variant ids; orders take store variant ids.
  const catalogIds = new Map<string, number>();
  async function catalogVariant(syncVariantId: string): Promise<number> {
    const hit = catalogIds.get(syncVariantId);
    if (hit) return hit;
    const r = await call<{ sync_variant: { variant_id: number } }>(`/sync/variant/${encodeURIComponent(syncVariantId)}`);
    catalogIds.set(syncVariantId, r.sync_variant.variant_id);
    return r.sync_variant.variant_id;
  }

  const address = (r: Recipient) => ({
    address1: r.line1,
    ...(r.line2 ? { address2: r.line2 } : {}),
    city: r.city,
    country_code: r.countryCode,
    ...(STATE_COUNTRIES.has(r.countryCode) && r.state ? { state_code: r.state } : {}),
    zip: r.postalCode,
  });

  return {
    name: "printful",

    async quoteShipping(recipient: Recipient, items: FulfilmentItem[]): Promise<ShippingQuote> {
      const lines = await Promise.all(items.map(async (i) => ({ variant_id: String(await catalogVariant(i.ref)), quantity: i.quantity })));
      const rates = await call<Array<{ id: string; name: string; rate: string; currency: string }>>("/shipping/rates", {
        method: "POST",
        body: { recipient: address(recipient), items: lines, currency: "USD", locale: "en_US" },
      });
      const usable = rates
        .filter((r) => r.currency?.toUpperCase() === "USD")
        .map((r) => ({ methodId: r.id, name: r.name.trim(), cents: rateToCents(r.rate) }))
        .filter((r): r is { methodId: string; name: string; cents: number } => r.cents !== null);
      if (!usable.length) throw new PrintfulError("Printful: no shipping to this address", 422);
      const best = usable.reduce((a, b) => (b.cents < a.cents ? b : a));
      return { ...best, currency: "usd" };
    },

    async createOrder({ externalId, recipient, items, shippingMethod }): Promise<FulfilmentOrder> {
      try {
        const o = await call<{ id: number; status: string }>(`/orders${opts.confirm ? "?confirm=true" : ""}`, {
          method: "POST",
          body: {
            external_id: externalId,
            shipping: shippingMethod,
            recipient: { name: recipient.name, email: recipient.email, ...(recipient.phone ? { phone: recipient.phone } : {}), ...address(recipient) },
            items: items.map((i) => ({ sync_variant_id: Number(i.ref), quantity: i.quantity })),
          },
        });
        return { id: String(o.id), status: o.status };
      } catch (err) {
        // Made already (an earlier try that timed out, or the webhook and the
        // page at the same moment): Printful refuses a repeat external_id, so
        // return the order that exists rather than make a second one.
        try {
          const o = await call<{ id: number; status: string }>(`/orders/@${encodeURIComponent(externalId)}`);
          return { id: String(o.id), status: o.status };
        } catch {
          throw err;
        }
      }
    },
  };
}
