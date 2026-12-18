import "server-only";
import type { FulfilmentProvider } from "./types";

// A pretend printer for testing the funnel before Printful is connected.
// Only allowed with Stripe test keys (config.ts refuses it with live keys).
// UNLOCK_MOCK_FAIL=yes makes every order fail, to test the failure path.
const made = new Map<string, string>();

export function mockFulfilment(): FulfilmentProvider {
  return {
    name: "mock",
    async quoteShipping(recipient) {
      const home = recipient.countryCode === "US";
      return { methodId: "STANDARD", name: home ? "Standard (test)" : "International (test)", cents: home ? 599 : 1299, currency: "usd" };
    },
    async createOrder({ externalId }) {
      if (process.env.UNLOCK_MOCK_FAIL === "yes") throw new Error("Mock printer is down (UNLOCK_MOCK_FAIL=yes)");
      const id = made.get(externalId) ?? `mock-${externalId.slice(0, 8)}`;
      made.set(externalId, id);
      return { id, status: "draft" };
    },
  };
}
