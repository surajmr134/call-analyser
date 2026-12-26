import assert from "node:assert/strict";
import test from "node:test";
import { shouldRevokeClientSession } from "../src/lib/access-status.ts";

test("revoke only when the tracker returns an explicit blocked status", () => {
  assert.equal(shouldRevokeClientSession({ allowed: false, status: "cancelled" }), true);
  assert.equal(shouldRevokeClientSession({ allowed: false, status: "Paused" }), true);
  assert.equal(shouldRevokeClientSession({ allowed: false, status: "churned" }), true);
  assert.equal(shouldRevokeClientSession({ allowed: false, status: "inactive" }), true);
  assert.equal(shouldRevokeClientSession({ allowed: false, status: "unknown" }), false);
  assert.equal(shouldRevokeClientSession({ allowed: false, status: "" }), false);
  assert.equal(shouldRevokeClientSession({ allowed: true, status: "active" }), false);
});
