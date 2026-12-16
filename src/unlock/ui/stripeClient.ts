"use client";

import { loadStripe, type Stripe } from "@stripe/stripe-js";

// Stripe.js loads once per page, from js.stripe.com (it must never be bundled).
let promise: Promise<Stripe | null> | null = null;
export const getStripeJs = (publishableKey: string) => (promise ??= loadStripe(publishableKey));

export const appearance = {
  theme: "night" as const,
  variables: {
    colorPrimary: "#d4a83a",
    colorBackground: "#18181b",
    colorText: "#f4f4f5",
    colorDanger: "#f87171",
    borderRadius: "12px",
    fontSizeBase: "16px",
  },
};
