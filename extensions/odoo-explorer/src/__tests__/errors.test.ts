import { describe, expect, it } from "vitest";
import { OdooError, asOdooError, classifyStatus, errorFromRpcName, isAbortError, toUserMessage } from "../lib/errors";

describe("classifyStatus", () => {
  it("maps HTTP statuses and rpc names", () => {
    expect(classifyStatus(401, "Unauthorized")).toBe("auth");
    expect(classifyStatus(403, "Forbidden")).toBe("forbidden");
    expect(classifyStatus(403, "AccessError")).toBe("forbidden");
    expect(classifyStatus(404, "Not found")).toBe("not_found");
    expect(classifyStatus(400, "Object sale.order doesn't exist")).toBe("not_found");
    expect(classifyStatus(400, "Invalid domain")).toBe("validation");
    expect(classifyStatus(500, "Server error")).toBe("server");
    expect(classifyStatus(418, "teapot")).toBe("unknown");
  });

  it("detects Odoo Online plan restrictions", () => {
    expect(classifyStatus(403, "External API is not available on your subscription plan")).toBe("plan_restricted");
  });
});

describe("errorFromRpcName", () => {
  it("maps Odoo exception names", () => {
    expect(errorFromRpcName("odoo.exceptions.AccessError", "nope").kind).toBe("forbidden");
    expect(errorFromRpcName("odoo.exceptions.MissingError", "missing").kind).toBe("not_found");
    expect(errorFromRpcName("odoo.exceptions.ValidationError", "bad").kind).toBe("validation");
    expect(errorFromRpcName("odoo.exceptions.UserError", "bad").kind).toBe("validation");
  });
});

describe("asOdooError and isAbortError", () => {
  it("passes through OdooError instances", () => {
    const error = new OdooError("auth", "bad key");
    expect(asOdooError(error)).toBe(error);
  });

  it("wraps generic errors with network hints", () => {
    expect(asOdooError(new Error("getaddrinfo ENOTFOUND host")).kind).toBe("network");
    expect(asOdooError(new Error("The operation was aborted")).kind).toBe("timeout");
    expect(asOdooError("boom").kind).toBe("unknown");
  });

  it("detects abort errors", () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    expect(isAbortError(abort)).toBe(true);
    expect(isAbortError(new Error("other"))).toBe(false);
  });
});

describe("toUserMessage", () => {
  it("builds friendly titles and messages for each kind", () => {
    expect(toUserMessage(new OdooError("network", "x")).title).toBe("Connection Error");
    expect(toUserMessage(new OdooError("auth", "x")).title).toBe("Authentication Failed");
    expect(toUserMessage(new OdooError("forbidden", "x")).title).toBe("Access Denied");
    expect(toUserMessage(new OdooError("timeout", "x")).title).toBe("Request Timed Out");
    expect(toUserMessage(new OdooError("validation", "bad")).message).toBe("bad");
    expect(toUserMessage(new OdooError("server", "oops")).title).toBe("Odoo Server Error");
    expect(toUserMessage(new OdooError("plan_restricted", "x")).title).toBe("External API Not Available");
  });

  it("adds the model installation hint for not_found", () => {
    const result = toUserMessage(new OdooError("not_found", "Object sale.order doesn't exist"), {
      model: "sale.order",
      notInstalledHint: "Is the Sales app installed?",
    });
    expect(result.title).toBe("Not Found");
    expect(result.message).toContain("sale.order");
    expect(result.message).toContain("Is the Sales app installed?");
  });
});

describe("security error messages", () => {
  it("maps insecure URL and redirect errors to clear titles", () => {
    const insecure = toUserMessage(new OdooError("insecure_url", "Use HTTPS for remote Odoo instances."));
    expect(insecure.title).toBe("Insecure Connection");
    expect(insecure.message).toContain("HTTPS");

    const redirect = toUserMessage(new OdooError("redirect", "Update the Odoo URL in your profile."));
    expect(redirect.title).toBe("Redirect Blocked");
    expect(redirect.message).toContain("Odoo URL");
  });
});

describe("SEC-06 server error sanitization", () => {
  it("strips HTML, escapes markdown and truncates server messages", () => {
    const raw = `<script>alert("x")</script><b>Boom</b> [link](https://evil.example) ${"a".repeat(500)}`;
    const result = toUserMessage(new OdooError("server", raw));
    expect(result.title).toBe("Odoo Server Error");
    expect(result.message).not.toContain("<script");
    expect(result.message).not.toContain("<b>");
    expect(result.message).not.toContain("](https://evil.example)");
    expect(result.message).toContain("\\[link\\]");
    expect(result.message.length).toBeLessThanOrEqual(310);
  });

  it("sanitizes validation and unknown errors too", () => {
    const validation = toUserMessage(new OdooError("validation", "<i>Bad</i> [x](https://evil.example)"));
    expect(validation.message).not.toContain("<i>");
    expect(validation.message).not.toContain("](https://evil.example)");
    const unknown = toUserMessage(new OdooError("unknown", "<script>x</script> [y](https://evil.example)"));
    expect(unknown.message).not.toContain("<script");
    expect(unknown.message).not.toContain("](https://evil.example)");
  });

  it("falls back to a generic message when sanitization removes everything", () => {
    const result = toUserMessage(new OdooError("server", "<script>alert(1)</script>"));
    expect(result.message).toBe("Odoo returned an error.");
  });
});

describe("COR-06 record-not-found messaging", () => {
  it("distinguishes a missing record from a missing model", () => {
    const recordError = new OdooError("not_found", "Record 5 was not found in sale.order", {
      model: "sale.order",
      recordId: 5,
    });
    const recordMessage = toUserMessage(recordError, {
      model: "sale.order",
      notInstalledHint: "Is the Sales app installed and accessible to this user?",
    });
    expect(recordMessage.title).toBe("Record Not Found");
    expect(recordMessage.message).toContain("Record 5");
    expect(recordMessage.message).toContain("deleted or is not accessible");
    expect(recordMessage.message).not.toContain("Is the Sales app installed");

    const modelMessage = toUserMessage(new OdooError("not_found", "Object sale.order doesn't exist"), {
      model: "sale.order",
      notInstalledHint: "Is the Sales app installed and accessible to this user?",
    });
    expect(modelMessage.title).toBe("Not Found");
    expect(modelMessage.message).toContain("sale.order");
    expect(modelMessage.message).toContain("Is the Sales app installed");
  });
});
