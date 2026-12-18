import { describe, expect, it } from "vitest";
import {
  extractDomain,
  formatItemSubtitle,
  getItemTypeLabel,
  maskSecret,
  renderItemDetailMarkdown,
} from "../src/lib/formatters";
import type { VaultItemDetail } from "../src/lib/types";

describe("formatters", () => {
  it("maskSecret always returns a fixed-length mask regardless of input length", () => {
    expect(maskSecret("a")).toBe("••••••••");
    expect(maskSecret("a-very-long-secret-password-123456")).toBe("••••••••");
  });

  it("maps item types to friendly labels", () => {
    expect(getItemTypeLabel("password")).toBe("Password");
    expect(getItemTypeLabel("note")).toBe("Secure Note");
    expect(getItemTypeLabel("card")).toBe("Credit Card");
    expect(getItemTypeLabel("identity")).toBe("Personal Info");
    expect(getItemTypeLabel("api_credential")).toBe("API Credential");
    expect(getItemTypeLabel("ssh_key")).toBe("SSH Key");
    expect(getItemTypeLabel("unknown")).toBe("Item");
  });

  it("extracts domain safely from full URLs and bare hostnames", () => {
    expect(extractDomain("https://www.github.com/login")).toBe("github.com");
    expect(extractDomain("http://api.example.com:8080/v1")).toBe("api.example.com");
    expect(extractDomain("example.org/app")).toBe("example.org");
    expect(extractDomain(undefined)).toBeUndefined();
  });

  it("formats subtitle preferring username, then domain", () => {
    expect(
      formatItemSubtitle({
        id: "1",
        title: "GH",
        type: "password",
        username: "hayk",
        url: "https://github.com",
        raw: {},
      }),
    ).toBe("hayk");
    expect(
      formatItemSubtitle({ id: "2", title: "Docs", type: "password", url: "https://docs.raycast.com", raw: {} }),
    ).toBe("docs.raycast.com");
    expect(formatItemSubtitle({ id: "3", title: "Note", type: "note", raw: {} })).toBe("");
  });

  it("masks secrets in detail markdown unless revealSecrets is true", () => {
    const item: VaultItemDetail = {
      id: "n-1",
      title: "Secret Note",
      type: "note",
      note: "top-secret-contents",
      fields: [{ key: "note", label: "Note", value: "top-secret-contents", secret: true }],
      raw: {},
    };

    const masked = renderItemDetailMarkdown(item, false);
    expect(masked).not.toContain("top-secret-contents");
    expect(masked).toContain("••••••••");

    const revealed = renderItemDetailMarkdown(item, true);
    expect(revealed).toContain("top-secret-contents");
  });
});
