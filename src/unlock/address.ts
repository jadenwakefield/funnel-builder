import "server-only";
import { z } from "zod";
import type { Recipient } from "./fulfilment";

// A shipping address as the page sends it (from Stripe's Address Element).
export const AddressSchema = z.object({
  name: z.string().trim().min(1).max(100),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).default(""),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().max(100).default(""),
  postalCode: z.string().trim().max(20).default(""),
  country: z.string().trim().regex(/^[A-Z]{2}$/),
  phone: z.string().trim().max(30).default(""),
});
export type Address = z.infer<typeof AddressSchema>;

export const TokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/);

export function toRecipient(a: Address, email: string): Recipient {
  return {
    name: a.name,
    line1: a.line1,
    line2: a.line2,
    city: a.city,
    state: a.state,
    postalCode: a.postalCode,
    countryCode: a.country,
    email,
    phone: a.phone,
  };
}
