import "server-only";
import { mockPrinter } from "../config";
import { mockFulfilment } from "./mock";
import type { FulfilmentProvider } from "./types";

export type { FulfilmentProvider, Recipient, FulfilmentItem, ShippingQuote } from "./types";

// The only place that picks a printer. Each artist's own Printful comes with
// phase D (printful.ts is ready for it): one shared token would send every
// artist's merch, and its bill, through one Printful account.
export function getFulfilment(): FulfilmentProvider {
  if (mockPrinter()) return mockFulfilment();
  throw new Error("No printer is connected");
}
