import { describe, expect, it } from "vitest";
import { getCardState } from "@src/lib/widgets/card-state";
import type { WidgetTarget } from "@src/lib/widgets/target";

const target: WidgetTarget = {
  profileId: "default",
  profileName: "Acme GmbH",
  environment: "live",
  apiKey: "placeholder",
  scope: "default:live:abc",
  label: "Acme GmbH · Live",
  shortLabel: "Live · Acme GmbH",
};
const ok = { kind: "ok" as const, target };

describe("getCardState", () => {
  it("loads until the target and data are known", () => {
    expect(getCardState({ targetState: undefined, data: undefined, error: undefined })).toEqual({ kind: "loading" });
    expect(getCardState({ targetState: ok, data: undefined, error: undefined })).toEqual({ kind: "loading" });
  });

  it("shows target problems with the Manage Accounts action", () => {
    expect(
      getCardState({ targetState: { kind: "account-not-found", accountName: "Nope" }, data: 1, error: undefined }),
    ).toMatchObject({ kind: "problem", title: 'No Account Named "Nope"', action: "manage-accounts" });
    expect(getCardState({ targetState: { kind: "corrupt" }, data: undefined, error: undefined })).toMatchObject({
      kind: "problem",
      action: "manage-accounts",
    });
    expect(
      getCardState({ targetState: undefined, targetError: new Error("x"), data: undefined, error: undefined }),
    ).toMatchObject({ kind: "problem", action: "reload" });
  });

  it("keeps the last data after a network error, marked as a failed refresh", () => {
    expect(getCardState({ targetState: ok, data: 5, error: { type: "StripeConnectionError" } })).toEqual({
      kind: "data",
      target,
      data: 5,
      refreshFailed: true,
    });
  });

  it("drops cached data when the key is rejected", () => {
    expect(getCardState({ targetState: ok, data: 5, error: { statusCode: 401 } })).toEqual({
      kind: "problem",
      title: "Key Rejected for Acme GmbH · Live",
      subtitle: "Update it in Manage Stripe Accounts",
      action: "manage-accounts",
    });
  });

  it("explains a failed first load", () => {
    expect(getCardState({ targetState: ok, data: undefined, error: new TypeError("fetch failed") })).toMatchObject({
      kind: "problem",
      title: "Can't Reach Stripe",
      action: "reload",
    });
  });

  it("shows fresh data", () => {
    expect(getCardState({ targetState: ok, data: 5, error: undefined })).toMatchObject({
      kind: "data",
      refreshFailed: false,
    });
  });
});
