import "server-only";
import { randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type { OrderItem, OrderUpsell } from "./flow";
import type { Recipient } from "./fulfilment";

// The unlock_leads and unlock_orders tables (supabase/migrations/0004, 0007).
// Service-role client only: these tables have no browser access at all.

export type Lead = {
  id: string;
  token: string;
  funnel_id: string | null;
  email: string;
  segment: "listener" | "artist";
  consent_text: string;
  kit_status: "pending" | "ok" | "failed" | "skipped";
  kit_error: string | null;
  created_at: string;
};

export type Order = {
  id: string;
  token: string;
  lead_id: string;
  funnel_id: string | null;
  artist_id: string | null;
  stripe_account_id: string | null;
  email: string;
  status: "pending_payment" | "paid";
  currency: string;
  shipping_cents: number;
  handling_cents: number;
  items: OrderItem[];
  items_cents: number;
  upsell: OrderUpsell | null;
  total_cents: number;
  shipping_method: string | null;
  shipping_name: string | null;
  recipient: Recipient | null;
  stripe_customer_id: string;
  payment_intent_id: string | null;
  payment_method_id: string | null;
  paid_at: string | null;
  fulfilment_provider: string | null;
  fulfilment_status: "none" | "pending" | "created" | "failed";
  fulfilment_order_id: string | null;
  fulfilment_error: string | null;
  fulfilment_attempts: number;
  kit_tagged: boolean;
  oto_status: "accepted" | "declined" | "requires_action" | "failed" | null;
  oto_cents: number | null;
  oto_payment_intent_id: string | null;
  oto_error: string | null;
  created_at: string;
};

// 24 random bytes → 32 URL-safe characters. Unguessable, so a page address
// with one can't be used to find someone else's order.
export const newToken = () => randomBytes(24).toString("base64url");
export const TOKEN = /^[A-Za-z0-9_-]{32}$/;

function db() {
  const c = createAdminClient();
  if (!c) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return c;
}

function must<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  if (r.data === null) throw new Error(`${what}: nothing came back`);
  return r.data;
}

// Saves the lead and, on a live page, adds them to the artist's Fans list
// (unlock_join, migration 0007). "too_many": a flood from one connection.
export async function joinPage(l: { funnelId: string; email: string; segment: Lead["segment"]; consent: string; ipHash: string | null }): Promise<Lead | "too_many"> {
  const { data, error } = await db().rpc("unlock_join", {
    p_funnel_id: l.funnelId,
    p_token: newToken(),
    p_email: l.email,
    p_segment: l.segment,
    p_consent: l.consent,
    p_ip_hash: l.ipHash,
  });
  if (error?.message.includes("too many")) return "too_many";
  if (error || !data) throw new Error(`join: ${error?.message ?? "nothing came back"}`);
  return data as Lead;
}

export async function leadByToken(token: string): Promise<Lead | null> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await db().from("unlock_leads").select().eq("token", token).maybeSingle();
  if (error) throw new Error(`lead: ${error.message}`);
  return data as Lead | null;
}

export async function leadById(id: string): Promise<Lead | null> {
  const { data, error } = await db().from("unlock_leads").select().eq("id", id).maybeSingle();
  if (error) throw new Error(`lead: ${error.message}`);
  return data as Lead | null;
}

export async function recentOrderCount(leadId: string, sinceMs: number): Promise<number> {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const { count, error } = await db().from("unlock_orders").select("id", { count: "exact", head: true }).eq("lead_id", leadId).gte("created_at", since);
  if (error) throw new Error(`recent orders: ${error.message}`);
  return count ?? 0;
}

// The buyer's Stripe customer from an earlier order, on the same Stripe
// account only: a customer on one account doesn't exist on another.
export async function lastCustomerId(leadId: string, account: string): Promise<string | null> {
  const { data } = await db()
    .from("unlock_orders")
    .select("stripe_customer_id")
    .eq("lead_id", leadId)
    .eq("stripe_account_id", account)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as { stripe_customer_id: string } | null)?.stripe_customer_id ?? null;
}

export type NewOrder = Pick<
  Order,
  | "lead_id"
  | "funnel_id"
  | "artist_id"
  | "stripe_account_id"
  | "email"
  | "currency"
  | "shipping_cents"
  | "handling_cents"
  | "items"
  | "items_cents"
  | "upsell"
  | "total_cents"
  | "shipping_method"
  | "shipping_name"
  | "recipient"
  | "stripe_customer_id"
  | "fulfilment_provider"
  | "fulfilment_status"
>;

export async function insertOrder(o: NewOrder): Promise<Order> {
  return must(await db().from("unlock_orders").insert({ ...o, token: newToken() }).select().single(), "insert order") as Order;
}

export async function orderByToken(token: string): Promise<Order | null> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await db().from("unlock_orders").select().eq("token", token).maybeSingle();
  if (error) throw new Error(`order: ${error.message}`);
  return data as Order | null;
}

export async function orderById(id: string): Promise<Order | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data, error } = await db().from("unlock_orders").select().eq("id", id).maybeSingle();
  if (error) throw new Error(`order: ${error.message}`);
  return data as Order | null;
}

export async function updateOrder(id: string, patch: Partial<Order>): Promise<void> {
  const { error } = await db()
    .from("unlock_orders")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(`update order: ${error.message}`);
}

// Changes the order only if a column still has the expected value, and says
// whether it did. Two copies of the server (the page and Stripe's webhook)
// can then race safely: only one wins, so tags and emails happen once.
export async function updateOrderIf(id: string, column: keyof Order, expected: string | boolean | null, patch: Partial<Order>): Promise<boolean> {
  let q = db()
    .from("unlock_orders")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  q = expected === null ? q.is(column, null) : q.eq(column, expected);
  const { data, error } = await q.select("id");
  if (error) throw new Error(`update order: ${error.message}`);
  return (data ?? []).length > 0;
}
