import assert from "node:assert/strict";
import { test } from "node:test";
import { widgetKind } from "../src/lib/widget-state.ts";

test("widgetKind: a missing login wins over everything", () => {
  assert.equal(widgetKind({ hasLogin: false, authError: "expired", hasBookings: true }), "login");
});

test("widgetKind: a refused login asks to log in again, even with saved bookings", () => {
  assert.equal(widgetKind({ hasLogin: true, authError: "Busy login expired.", hasBookings: true }), "loginExpired");
  assert.equal(widgetKind({ hasLogin: true, authError: "Busy login expired.", hasBookings: false }), "loginExpired");
});

test("widgetKind: without an auth error, bookings decide between ready and empty", () => {
  assert.equal(widgetKind({ hasLogin: true, hasBookings: true }), "ready");
  assert.equal(widgetKind({ hasLogin: true, authError: "", hasBookings: false }), "empty");
});
