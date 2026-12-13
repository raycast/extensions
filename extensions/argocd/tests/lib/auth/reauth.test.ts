import { describe, expect, it } from "vitest";
import { nextAutoLogin } from "../../../src/lib/auth/reauth";
import { AuthError } from "../../../src/lib/auth/provider";
import type { ArgoInstance } from "../../../src/lib/config/instances";

function instance(id: string, authMode: ArgoInstance["authMode"] = "sso"): ArgoInstance {
  return {
    id,
    name: id,
    baseUrl: `https://${id}.example.com`,
    env: "prod",
    authMode,
    allowWrite: false,
    enabled: true,
  };
}

const expired = (id: string) => new AuthError("expired", id, `${id}.example.com`, true);
const missing = (id: string) => new AuthError("no session", id, `${id}.example.com`);

describe("nextAutoLogin", () => {
  it("picks an instance whose session expired", () => {
    const a = instance("a");
    expect(nextAutoLogin([{ instance: a, error: expired("a") }], new Set())).toBe(a);
  });

  it("covers the argocd CLI mode too", () => {
    const a = instance("a", "cli");
    expect(nextAutoLogin([{ instance: a, error: expired("a") }], new Set())).toBe(a);
  });

  it("leaves an instance that never had a session to the explicit action", () => {
    expect(nextAutoLogin([{ instance: instance("a"), error: missing("a") }], new Set())).toBeUndefined();
  });

  it("never starts a login for the token mode, which has none", () => {
    const a = instance("a", "token");
    expect(nextAutoLogin([{ instance: a, error: expired("a") }], new Set())).toBeUndefined();
  });

  it("ignores errors that are not about credentials", () => {
    expect(nextAutoLogin([{ instance: instance("a"), error: new Error("boom") }], new Set())).toBeUndefined();
    expect(nextAutoLogin([{ instance: instance("a"), error: undefined }], new Set())).toBeUndefined();
  });

  it("tries each instance once, then moves to the next one", () => {
    const a = instance("a");
    const b = instance("b");
    const failures = [
      { instance: a, error: expired("a") },
      { instance: b, error: expired("b") },
    ];
    expect(nextAutoLogin(failures, new Set())).toBe(a);
    expect(nextAutoLogin(failures, new Set(["a"]))).toBe(b);
    expect(nextAutoLogin(failures, new Set(["a", "b"]))).toBeUndefined();
  });
});
