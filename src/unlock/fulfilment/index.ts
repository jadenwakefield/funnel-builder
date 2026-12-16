import "server-only";
import type { UnlockConfig } from "../config";
import { mockFulfilment } from "./mock";
import { printful } from "./printful";
import type { FulfilmentProvider } from "./types";

export type { FulfilmentProvider, Recipient, FulfilmentItem, ShippingQuote } from "./types";

// The only place that picks a printer. To move to a Shopify store later, add
// shopify.ts implementing FulfilmentProvider and choose it here.
export function getFulfilment(cfg: UnlockConfig): FulfilmentProvider {
  if (cfg.fulfilment.provider === "mock") return mockFulfilment();
  return printful({ token: cfg.fulfilment.printfulToken, storeId: cfg.fulfilment.printfulStoreId, confirm: cfg.fulfilment.confirmOrders });
}
