import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseConfigText } from "../src/lib/config-file";
import { diagnoseDocument, diagnoseLegacyDirs } from "../src/lib/doctor";
import type { Scope } from "../src/lib/scope";
import { findSecrets, maskSecret, moveSecretToFile, secretFileName } from "../src/lib/secrets";
import { fixtureText, loadBundledSchema, tempDir } from "./helpers";

const schema = loadBundledSchema("config");
const scope: Scope = {
  id: "global",
  kind: "global",
  fileKind: "opencode",
  title: "Global Config",
  path: "/x/opencode.json",
  exists: true,
  duplicates: [],
  readOnly: false,
};

describe("findSecrets", () => {
  it("finds plain-text credentials but not references", () => {
    const findings = findSecrets({
      provider: { a: { options: { apiKey: "sk-live-1234567890", baseURL: "https://x" } } },
      providers: { b: { settings: { apiKey: "{env:B_KEY}" } } },
      mcp: {
        servers: {
          s: { headers: { Authorization: "Bearer abcdefghijkl" }, environment: { GITHUB_TOKEN: "ghp_123456789" } },
        },
      },
    });
    expect(findings.map((f) => f.label)).toEqual([
      "provider.a.options.apiKey",
      "mcp.servers.s.headers.Authorization",
      "mcp.servers.s.environment.GITHUB_TOKEN",
    ]);
    expect(findings[0].preview).not.toContain("1234567");
  });

  it("finds client certificate keys and passphrases", () => {
    const findings = findSecrets({
      providers: {
        corp: { settings: { tls: { cert: "{file:~/c.pem}", key: "-----BEGIN KEY-----abc", passphrase: "hunter22" } } },
      },
    });
    expect(findings.map((f) => f.label)).toEqual([
      "providers.corp.settings.tls.key",
      "providers.corp.settings.tls.passphrase",
    ]);
  });

  it("masks values", () => {
    expect(maskSecret("short")).toBe("•••••");
    expect(maskSecret("sk-abcdefghijklmnop")).toMatch(/^sk-•+nop$/);
  });

  it("names secret files readably", () => {
    expect(secretFileName(["providers", "acme", "settings", "apiKey"])).toBe("acme-api-key");
    expect(secretFileName(["mcp", "servers", "gh", "headers", "Authorization"])).toBe("gh-authorization");
  });

  it("moves a secret to a private file without overwriting other secrets", async () => {
    const dir = tempDir();
    fs.writeFileSync(path.join(dir, "acme-api-key"), "other");
    const move = await moveSecretToFile("sk-123", ["providers", "acme", "settings", "apiKey"], dir, "/nowhere");
    expect(move.file).toBe(path.join(dir, "acme-api-key-2"));
    expect(fs.readFileSync(move.file, "utf8")).toBe("sk-123");
    expect(fs.statSync(move.file).mode & 0o777).toBe(0o600);
    expect(move.change).toEqual({ path: ["providers", "acme", "settings", "apiKey"], value: `{file:${move.file}}` });
  });
});

describe("diagnoseDocument", () => {
  it("reports outdated keys with migration fixes, secrets and a missing $schema", () => {
    const text = fixtureText("v1-config.jsonc").replace('"$schema": "https://opencode.ai/config.json",', "");
    const doc = { path: scope.path, exists: true, text, ...parseConfigText(text) };
    doc.data = { ...doc.data, provider: { x: { options: { apiKey: "sk-plain-123456" } } } };
    const issues = diagnoseDocument(scope, doc, schema);
    const byTitle = Object.fromEntries(issues.map((i) => [i.title, i]));
    expect(byTitle["Outdated: provider"].fix).toEqual({ type: "migrate", groups: ["providers"] });
    expect(byTitle["Outdated: mcp.playwright"].fix).toEqual({ type: "migrate", groups: ["mcp"] });
    expect(byTitle["Plain-text secret: provider.x.options.apiKey"].fix).toEqual({
      type: "move-secret",
      path: ["provider", "x", "options", "apiKey"],
    });
    expect(byTitle["No $schema reference"].fix).toEqual({ type: "add-schema" });
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("reports syntax errors only", () => {
    const text = '{ "a": ';
    const issues = diagnoseDocument(scope, { path: scope.path, exists: true, text, ...parseConfigText(text) }, schema);
    expect(issues.map((i) => i.title)).toEqual(["Syntax error"]);
  });

  it("offers no fixes for read-only files", () => {
    const text = '{ "autoupdate": true }';
    const issues = diagnoseDocument(
      { ...scope, readOnly: true },
      { path: scope.path, exists: true, text, ...parseConfigText(text) },
      schema,
    );
    expect(issues.every((i) => i.fix === undefined)).toBe(true);
  });
});

describe("diagnoseLegacyDirs", () => {
  it("suggests renaming singular folders when the plural one doesn't exist", async () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, "agent"));
    fs.mkdirSync(path.join(dir, "command"));
    fs.mkdirSync(path.join(dir, "commands"));
    const issues = await diagnoseLegacyDirs(scope, dir);
    expect(issues.map((i) => [i.title, i.fix?.type])).toEqual([
      ["Legacy folder name: agent/", "rename-dir"],
      ["Legacy folder name: command/", undefined],
    ]);
  });
});
