import { describe, expect, it } from "vitest";
import {
  buildListUrl,
  buildRecordUrl,
  isLoopbackHost,
  normalizeBaseUrl,
  redactUrlCredentials,
  validateSecureBaseUrl,
} from "../lib/url";

describe("normalizeBaseUrl", () => {
  it("strips trailing slashes", () => {
    expect(normalizeBaseUrl("https://mycompany.odoo.com/")).toBe("https://mycompany.odoo.com");
    expect(normalizeBaseUrl("https://mycompany.odoo.com///")).toBe("https://mycompany.odoo.com");
  });

  it("adds https when the scheme is missing", () => {
    expect(normalizeBaseUrl("mycompany.odoo.com")).toBe("https://mycompany.odoo.com");
  });

  it("keeps deployment path prefixes", () => {
    expect(normalizeBaseUrl("http://localhost:8069/erp/")).toBe("http://localhost:8069/erp");
  });

  it("strips the Odoo web path that users copy from the browser", () => {
    expect(normalizeBaseUrl("http://localhost:8069/odoo/")).toBe("http://localhost:8069");
    expect(normalizeBaseUrl("https://mycompany.odoo.com/web")).toBe("https://mycompany.odoo.com");
    expect(normalizeBaseUrl("https://mycompany.odoo.com/odoo")).toBe("https://mycompany.odoo.com");
  });

  it("rejects empty, invalid and non-http URLs", () => {
    expect(() => normalizeBaseUrl("")).toThrow("Odoo URL is required");
    expect(() => normalizeBaseUrl("ftp://example.com")).toThrow("http or https");
    expect(() => normalizeBaseUrl("http://")).toThrow("Invalid Odoo URL");
  });
});

describe("record and list URLs", () => {
  it("builds a version-agnostic record URL", () => {
    expect(buildRecordUrl("https://mycompany.odoo.com/", "sale.order", 42)).toBe(
      "https://mycompany.odoo.com/web#id=42&model=sale.order&view_type=form",
    );
  });

  it("builds a list URL", () => {
    expect(buildListUrl("https://mycompany.odoo.com", "account.move")).toBe(
      "https://mycompany.odoo.com/web#model=account.move&view_type=list",
    );
  });

  it("encodes the model name", () => {
    expect(buildRecordUrl("https://example.com", "x.y z", 1)).toBe(
      "https://example.com/web#id=1&model=x.y%20z&view_type=form",
    );
  });
});

describe("validateSecureBaseUrl", () => {
  it("accepts HTTPS for remote and loopback hosts", () => {
    expect(validateSecureBaseUrl("https://mycompany.odoo.com/")).toBe("https://mycompany.odoo.com");
    expect(validateSecureBaseUrl("https://localhost:8069")).toBe("https://localhost:8069");
  });

  it("rejects plain HTTP for remote hosts with an actionable message", () => {
    expect(() => validateSecureBaseUrl("http://example.com")).toThrow(/HTTPS/);
    expect(() => validateSecureBaseUrl("http://192.168.1.10:8069")).toThrow(/HTTPS/);
    try {
      validateSecureBaseUrl("http://example.com");
      throw new Error("expected rejection");
    } catch (error) {
      expect((error as Error).name).toBe("InsecureUrlError");
      expect((error as Error).message).toContain("profile");
      expect((error as Error).message).toContain("API key");
    }
  });

  it("rejects loopback HTTP unless the development exception is explicitly enabled", () => {
    for (const url of ["http://localhost:8069", "http://127.0.0.1:8069", "http://[::1]:8069"]) {
      expect(() => validateSecureBaseUrl(url)).toThrow(/Allow HTTP for localhost/);
      expect(validateSecureBaseUrl(url, { allowInsecureLoopback: true })).toBe(normalizeBaseUrl(url));
    }
    expect(validateSecureBaseUrl("http://127.0.0.5:8069", { allowInsecureLoopback: true })).toBe(
      "http://127.0.0.5:8069",
    );
  });

  it("identifies loopback hosts only", () => {
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("[::1]")).toBe(true);
    expect(isLoopbackHost("example.com")).toBe(false);
    expect(isLoopbackHost("localhost.example.com")).toBe(false);
  });
});

describe("URL credentials and Odoo browser URL normalization (SEC-04 / COR-07)", () => {
  it("rejects URLs containing embedded credentials", () => {
    expect(() => normalizeBaseUrl("https://user:pass@example.com/odoo")).toThrow(/embedded credentials/);
    expect(() => normalizeBaseUrl("https://user@example.com")).toThrow(/embedded credentials/);
    expect(() => validateSecureBaseUrl("https://user:pass@example.com")).toThrow(/embedded credentials/);
  });

  it("redacts credentials for display", () => {
    expect(redactUrlCredentials("https://user:pass@example.com/erp")).toBe("https://example.com/erp");
    expect(redactUrlCredentials("https://example.com")).toBe("https://example.com");
  });

  it("normalizes pasted modern and legacy Odoo browser URLs", () => {
    expect(normalizeBaseUrl("https://example.com/odoo/web")).toBe("https://example.com");
    expect(normalizeBaseUrl("https://example.com/web#id=1&model=sale.order")).toBe("https://example.com");
    expect(normalizeBaseUrl("https://example.com/?x=1")).toBe("https://example.com");
    expect(normalizeBaseUrl("https://example.com/odoo?debug=1")).toBe("https://example.com");
    expect(normalizeBaseUrl("https://example.com/odoo/action-10")).toBe("https://example.com");
    expect(normalizeBaseUrl("https://example.com/odoo/sales/orders/5?debug=1#top")).toBe("https://example.com");
  });

  it("preserves legitimate deployment base paths", () => {
    expect(normalizeBaseUrl("https://example.com/erp")).toBe("https://example.com/erp");
    expect(normalizeBaseUrl("https://example.com/erp/odoo/action-10")).toBe("https://example.com/erp");
    expect(normalizeBaseUrl("https://example.com/erp/web#id=1&model=sale.order")).toBe("https://example.com/erp");
  });
});
