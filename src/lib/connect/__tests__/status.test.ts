// Run: npm run test:unlock (Node's own test runner, types stripped natively).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCOUNT_ID, STANDARD_CONTROLLER, platformKeyProblem, returnBase, stripeState } from "../status.ts";

const row = (id: string | null, charges: boolean, details: boolean) => ({
  stripe_account_id: id,
  stripe_charges_enabled: charges,
  stripe_details_submitted: details,
});

test("stripeState: no row or no account is 'none'", () => {
  assert.equal(stripeState(null), "none");
  assert.equal(stripeState(row(null, false, false)), "none");
});

test("stripeState: connected only when charges are enabled", () => {
  assert.equal(stripeState(row("acct_123", false, false)), "needs_details");
  assert.equal(stripeState(row("acct_123", false, true)), "needs_details");
  assert.equal(stripeState(row("acct_123", true, true)), "connected");
});

test("ACCOUNT_ID accepts Stripe account ids only", () => {
  assert.ok(ACCOUNT_ID.test("acct_1QabcDEF234"));
  for (const bad of ["", "acct_", "cus_123", "acct_12 3", "acct_1;drop"]) assert.ok(!ACCOUNT_ID.test(bad), bad);
});

test("the account is Standard-style: full Dashboard, artist pays fees, Stripe owns losses and details", () => {
  assert.deepEqual(STANDARD_CONTROLLER, {
    stripe_dashboard: { type: "full" },
    fees: { payer: "account" },
    losses: { payments: "stripe" },
    requirement_collection: "stripe",
  });
});

test("platformKeyProblem refuses missing, odd and unswitched live keys", () => {
  assert.match(platformKeyProblem("", "") ?? "", /missing/);
  assert.match(platformKeyProblem("pk_test_abc", "") ?? "", /must start/);
  assert.match(platformKeyProblem("sk_live_abc", "") ?? "", /UNLOCK_LIVE/);
  assert.equal(platformKeyProblem("sk_live_abc", "yes"), null);
  assert.equal(platformKeyProblem("sk_test_abc", ""), null);
});

test("returnBase prefers the app address and drops trailing slashes", () => {
  assert.equal(returnBase("https://fans.example.com/", "http://localhost:3100"), "https://fans.example.com");
  assert.equal(returnBase("", "http://localhost:3100"), "http://localhost:3100");
});
