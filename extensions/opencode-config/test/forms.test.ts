import { describe, expect, it } from "vitest";
import {
  buildEntityEntry,
  buildMcpServer,
  buildProvider,
  entityFields,
  entityFormValues,
  formatModelLines,
  mcpFormValues,
  parseModelLines,
  providerFormValues,
} from "../src/lib/forms";
import { validateConfig } from "../src/lib/validate";
import { diffToChanges } from "../src/lib/migrations";
import { toggleChange, valueBelow } from "../src/lib/entries";
import { fixture, loadBundledSchema } from "./helpers";

const schema = loadBundledSchema("config");

describe("MCP server form", () => {
  it("round-trips a local server and keeps settings the form doesn't show", () => {
    const before = {
      type: "local",
      command: ["npx", "-y", "@acme/mcp server"],
      environment: { TOKEN: "{env:ACME}" },
      codemode: true,
    };
    const values = mcpFormValues(before);
    expect(values.command).toBe("npx -y '@acme/mcp server'");
    expect(values.environment).toBe("TOKEN={env:ACME}");
    const { value, errors } = buildMcpServer(before, values);
    expect(errors).toEqual({});
    expect(value).toEqual(before);
  });

  it("switches a server from local to remote and drops local-only keys", () => {
    const values = { ...mcpFormValues({ type: "local", command: ["x"], cwd: "/a" }), type: "remote" as const };
    values.url = "https://mcp.example.com";
    values.headers = "Authorization: Bearer {env:T}";
    values.oauth = "off";
    values.enabled = false;
    values.startup = "5000";
    const { value } = buildMcpServer({ type: "local", command: ["x"], cwd: "/a" }, values);
    expect(value).toEqual({
      type: "remote",
      url: "https://mcp.example.com",
      headers: { Authorization: "Bearer {env:T}" },
      oauth: false,
      disabled: true,
      timeout: { startup: 5000 },
    });
    expect(validateConfig(schema, { mcp: { servers: { s: value } } }).issues).toEqual([]);
  });

  it("reports missing and invalid values", () => {
    const values = mcpFormValues({ type: "remote" });
    values.url = "mcp.example.com";
    values.execution = "-1";
    const { value, errors } = buildMcpServer({}, values);
    expect(value).toBeUndefined();
    expect(Object.keys(errors).sort()).toEqual(["execution", "url"]);
  });

  it("reads V1 servers", () => {
    const values = mcpFormValues({ url: "https://x", enabled: false, timeout: 3000 });
    expect(values).toMatchObject({ type: "remote", enabled: false, startup: "3000", execution: "3000" });
  });
});

describe("provider form", () => {
  it("formats and parses model lines, keeping model details", () => {
    const models = { a: { name: "Model A", limit: { context: 1000 } }, b: {} };
    expect(formatModelLines(models)).toBe("a = Model A\nb");
    expect(parseModelLines("a = Renamed\nc", models)).toEqual({
      value: { a: { name: "Renamed", limit: { context: 1000 } }, c: {} },
    });
    expect(parseModelLines("bad id", {}).error).toBeTruthy();
  });

  it("builds a custom OpenAI-compatible provider with an env key", () => {
    const values = {
      ...providerFormValues(undefined),
      name: "Acme",
      package: "@opencode/ai/providers/openai-compatible",
      baseURL: "https://api.acme.dev/v1",
      apiKeyMode: "env" as const,
      envName: "ACME_API_KEY",
      models: "acme-large = Acme Large",
    };
    const { value, errors } = buildProvider(undefined, values);
    expect(errors).toEqual({});
    expect(value).toEqual({
      name: "Acme",
      package: "@opencode/ai/providers/openai-compatible",
      env: ["ACME_API_KEY"],
      settings: { baseURL: "https://api.acme.dev/v1" },
      models: { "acme-large": { name: "Acme Large" } },
    });
    expect(validateConfig(schema, { providers: { acme: value } }).issues).toEqual([]);
  });

  it("stores a file reference and keeps an existing key untouched", () => {
    const withFile = buildProvider(
      {},
      { ...providerFormValues({}), apiKeyMode: "file", apiKey: "sk-123" },
      "{file:~/k}",
    );
    expect(withFile.value).toEqual({ settings: { apiKey: "{file:~/k}" } });
    const previous = { settings: { apiKey: "{env:X}", timeout: 5 } };
    const values = providerFormValues(previous);
    expect(values.apiKeyMode).toBe("keep");
    expect(buildProvider(previous, values).value).toEqual(previous);
  });

  it("rejects a blank key in private file mode, even with a reference ready", () => {
    const blank = buildProvider({}, { ...providerFormValues({}), apiKeyMode: "file", apiKey: "  " }, "{file:pending}");
    expect(blank.value).toBeUndefined();
    expect(blank.errors.apiKey).toBe("Paste the API key");
  });
});

describe("agent and command forms", () => {
  it("keeps an explicit false that overrides another file", () => {
    const values = entityFormValues("agents", { hidden: false, disabled: false });
    expect(values).toMatchObject({ hidden: false, disabled: false });
    // Another file hides and disables the agent: unchecked must still be written as false.
    const below = { hidden: true, disabled: true };
    expect(entityFields("agents", values, {}, below).fields).toMatchObject({ hidden: false, disabled: false });
    // Already false here: kept even without knowing the other files.
    expect(entityFields("agents", values, { hidden: false }).fields.hidden).toBe(false);
    // Nothing to override: unchecked removes the key.
    expect(entityFields("agents", values, { hidden: true }).fields).toMatchObject({
      hidden: undefined,
      disabled: undefined,
    });
  });

  it("enables an entry another file disables with an explicit false", () => {
    expect(toggleChange(["agents", "a"], { disabled: true }, false, true)).toEqual({
      path: ["agents", "a", "disabled"],
      value: false,
    });
    expect(toggleChange(["agents", "a"], { disabled: true }, false)).toEqual({
      path: ["agents", "a", "disabled"],
      value: undefined,
    });
    const layers = [
      { id: "global", data: { agents: { a: { disabled: true } } } },
      { id: "project", data: { agents: { a: {} } } },
      { id: "system", data: { agents: { a: { disabled: false } } } },
    ];
    expect(valueBelow(layers, "project", ["agents", "a", "disabled"])).toBe(true);
    expect(valueBelow(layers, "global", ["agents", "a", "disabled"])).toBeUndefined();
  });

  it("replaces outdated agent aliases and keeps other settings", () => {
    const previous = { maxSteps: 3, prompt: "Old", permissions: [{ action: "edit", resource: "*", effect: "deny" }] };
    const values = entityFormValues("agents", previous);
    expect(values).toMatchObject({ steps: "3", body: "Old" });
    const { fields, errors } = entityFields("agents", { ...values, mode: "subagent" }, previous);
    expect(errors).toEqual({});
    const entry = buildEntityEntry("agents", previous, fields, values.body);
    expect(entry).toEqual({
      steps: 3,
      mode: "subagent",
      system: "Old",
      permissions: previous.permissions,
    });
    expect(validateConfig(schema, { agents: { a: entry } }).issues).toEqual([]);
  });

  it("checks agent colors and command templates", () => {
    const agent = entityFields("agents", { ...entityFormValues("agents", {}), color: "red" }, {});
    expect(agent.errors.color).toBeTruthy();
    const command = entityFields("commands", entityFormValues("commands", {}), {});
    expect(command.errors.body).toBeTruthy();
  });

  it("maps the command subagent choice and drops subtask", () => {
    const values = { ...entityFormValues("commands", { subtask: true, template: "Do it" }), agent: "plan" };
    expect(values.subagent).toBe("true");
    const { fields } = entityFields("commands", { ...values, subagent: "false" }, {});
    const entry = buildEntityEntry("commands", { subtask: true, template: "x" }, fields, "Do it");
    expect(entry).toEqual({ agent: "plan", subagent: false, template: "Do it" });
  });
});

describe("forms round-trip the V2 fixture", () => {
  const data = fixture("v2-config.jsonc") as Record<string, Record<string, Record<string, unknown>>>;

  it("saving an untouched form changes nothing", () => {
    for (const [, server] of Object.entries(data.mcp?.servers ?? {})) {
      const built = buildMcpServer(server, mcpFormValues(server));
      expect(built.errors).toEqual({});
      expect(diffToChanges(server, built.value)).toEqual([]);
    }
    for (const [, provider] of Object.entries(data.providers ?? {})) {
      const built = buildProvider(provider, providerFormValues(provider));
      expect(built.errors).toEqual({});
      expect(diffToChanges(provider, built.value)).toEqual([]);
    }
    for (const kind of ["agents", "commands"] as const) {
      for (const [, entry] of Object.entries(data[kind] ?? {})) {
        const values = entityFormValues(kind, entry);
        const { fields } = entityFields(kind, values, entry);
        expect(diffToChanges(entry, buildEntityEntry(kind, entry, fields, values.body))).toEqual([]);
      }
    }
  });
});
