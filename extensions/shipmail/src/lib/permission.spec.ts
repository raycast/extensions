import { describe, expect, test } from "bun:test";
import { AuthorizationError, NotFoundError, ShipmailError } from "shipmail";

import { connectionsUrl, isPermissionError, permissionEmptyView, permissionNeededTitle } from "./permission";

describe("isPermissionError", () => {
  test("accepts a scope refusal", () => {
    expect(
      isPermissionError(
        new ShipmailError("Insufficient", { status: 403, type: "authorization_error", code: "insufficient_scope" }),
      ),
    ).toBe(true);
    expect(isPermissionError(new AuthorizationError("Insufficient", undefined, undefined, "insufficient_scope"))).toBe(
      true,
    );
  });

  test("rejects a mailbox access refusal, which carries no code", () => {
    expect(isPermissionError(new AuthorizationError("You do not have access to this mailbox."))).toBe(false);
    expect(isPermissionError(new ShipmailError("Forbidden", { status: 403, type: "authorization_error" }))).toBe(false);
  });

  test("rejects other errors", () => {
    expect(isPermissionError(new ShipmailError("Gone", { status: 404, type: "not_found" }))).toBe(false);
    expect(isPermissionError(new NotFoundError("Gone"))).toBe(false);
    expect(isPermissionError(new ShipmailError("Unauthorized", { status: 401, type: "authentication_error" }))).toBe(
      false,
    );
    expect(isPermissionError(new ShipmailError("Forbidden", { status: 403, type: undefined }))).toBe(false);
    expect(isPermissionError(new Error("network"))).toBe(false);
    expect(isPermissionError(undefined)).toBe(false);
  });

  test("rejects an authorization error that names another refusal", () => {
    const held = new ShipmailError("Held", {
      status: 403,
      type: "authorization_error",
      code: "external_send_requires_review",
    });
    const owner = new ShipmailError("Owner", {
      status: 403,
      type: "authorization_error",
      reason: "owner_confirmation_required",
    });
    expect(isPermissionError(held)).toBe(false);
    expect(isPermissionError(owner)).toBe(false);
  });
});

describe("permission copy", () => {
  test("names the missing booking pages permission in the empty view", () => {
    expect(permissionEmptyView("booking_pages")).toEqual({
      title: "Booking pages permission needed",
      description:
        "Shipmail for Raycast can't read your booking pages yet. Add the Booking pages permission to this connection in Shipmail, then try again.",
    });
  });

  test("titles the toast with the permission's label", () => {
    expect(permissionNeededTitle("send_mail")).toBe("Send mail permission needed");
  });

  test("opens Developer > Connections in the session's organization", () => {
    expect(connectionsUrl("org_123")).toBe("https://shipmail.to/open?org=org_123&to=%2Fdeveloper%2Fconnections");
  });
});
