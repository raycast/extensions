const assert = require("node:assert/strict");
const { readFileSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

// Raycast's UI API is supplied by the host and cannot run in Node's test runner.
function loadSource(relativePath) {
  const source = readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
  });
  const exports = {};
  const api = { Icon: { Terminal: "terminal", Globe: "globe" }, Color: {} };
  const utils = { getFavicon: (url) => ({ source: url }) };
  new Function("require", "exports", outputText)((id) => {
    if (id === "@raycast/api") return api;
    if (id === "@raycast/utils") return utils;
    return require(id);
  }, exports);
  return exports;
}

const { getRaycastServer, getSetupMarkdown } = loadSource("src/registries/builtin/configuration.ts");
const { getAccessories, matchesRegistrySearch } = loadSource("src/registries/builtin/utils.ts");
const { OFFICIAL_ENTRIES, COMMUNITY_ENTRIES } = loadSource("src/registries/builtin/entries.ts");
const { writeMCPConfig } = loadSource("src/shared/mcp.ts");
const linear = OFFICIAL_ENTRIES.find((entry) => entry.name === "linear");
const elevenlabs = OFFICIAL_ENTRIES.find((entry) => entry.name === "elevenlabs");
const kilobat = OFFICIAL_ENTRIES.find((entry) => entry.name === "kilobat-cli");

test("Tomako is searchable and uses its public OAuth client through mcp-remote", () => {
  const entry = OFFICIAL_ENTRIES.find((item) => item.name === "tomako");
  assert.ok(entry);
  assert.ok(matchesRegistrySearch(entry, "marketing"));
  const server = getRaycastServer(entry);
  assert.equal(server.transport, "stdio");
  assert.equal(server.command, "npx");
  assert.equal(server.args[2], "https://tomako.ai/api/mcp");
  assert.equal(server.args[3], "37642");
  assert.ok(server.args.includes("--client-metadata-url"));
  assert.equal(
    server.args[server.args.indexOf("--client-metadata-url") + 1],
    "https://raw.githubusercontent.com/TomakoAI/tomako-agent-plugin/main/oauth/mcp-remote.json",
  );
  assert.equal(server.env, undefined);
});

test("AI/ML API connects directly in Raycast and uses mcp-remote in other clients", () => {
  const entry = OFFICIAL_ENTRIES.find((item) => item.name === "aimlapi");
  assert.ok(entry);
  assert.ok(matchesRegistrySearch(entry, "aimlapi"));
  const server = getRaycastServer(entry);
  assert.equal(server.transport, "sse");
  assert.equal(server.url, "https://mcp.aimlapi.com/mcp");
  assert.equal(server.headers, undefined);
  assert.equal(entry.configuration.command, "npx");
  assert.deepEqual(entry.configuration.args, ["-y", "mcp-remote", server.url]);
});

test("WA Smart Sender keeps its favicon and direct HTTP registry configuration", () => {
  const entry = OFFICIAL_ENTRIES.find((item) => item.name === "wa-smart-sender");
  assert.ok(entry);
  assert.deepEqual(entry.icon, { source: entry.homepage });
  const server = getRaycastServer(entry);
  assert.equal(server.transport, "sse");
  assert.equal(server.url, entry.remoteUrl);
});

test("Terno uses the local bridge bundled with the Mac app", () => {
  const entry = OFFICIAL_ENTRIES.find((item) => item.name === "terno");
  assert.ok(entry);
  assert.ok(matchesRegistrySearch(entry, "email"));
  const server = getRaycastServer(entry);
  assert.equal(server.transport, "stdio");
  assert.equal(server.command, "/Applications/Terno.app/Contents/Resources/bin/terno-mcp");
  assert.deepEqual(server.args, []);
  assert.equal(server.env, undefined);
});

test("Kilobat uses the installed local executable and explains its prerequisites", () => {
  const server = getRaycastServer(kilobat);
  assert.equal(server.transport, "stdio");
  assert.equal(server.command, "kilobat");
  assert.deepEqual(server.args, ["mcp"]);
  const setup = getSetupMarkdown(kilobat);
  assert.match(setup, /macOS 14\+/);
  assert.match(setup, /separately installed/);
  assert.match(setup, /command -v kilobat/);
  assert.match(setup, /change settings/);
});

test("Linear installs directly in Raycast without npx or npm dependencies", () => {
  const server = getRaycastServer(linear);
  assert.equal(server.transport, "sse");
  assert.equal(server.url, "https://mcp.linear.app/mcp");
  assert.equal(server.name, "Linear");
  assert.ok(!("command" in server));
  assert.ok(!("args" in server));
  assert.ok(!("env" in server));
  assert.deepEqual(getAccessories(linear), [{ icon: "globe", tooltip: "HTTP" }]);
});

test("local servers retain their command, arguments and credentials", () => {
  const localEntries = OFFICIAL_ENTRIES.filter((entry) => !entry.remoteUrl);
  assert.ok(localEntries.some((entry) => entry.configuration.env));
  for (const entry of localEntries) {
    const server = getRaycastServer(entry);
    assert.equal(server.transport, "stdio");
    assert.equal(server.command, entry.configuration.command);
    assert.deepEqual(server.args, entry.configuration.args);
    assert.deepEqual(server.env, entry.configuration.env);
    assert.ok(!("url" in server));
  }
});

test("Linear setup explains both the direct connection and the local proxy requirements", () => {
  const markdown = getSetupMarkdown(linear);
  const [raycastSetup, proxySetup] = markdown.split("## Other clients");
  assert.match(raycastSetup, /Node\.js is not required in Raycast/);
  assert.match(proxySetup, /Claude, Cursor, and Windsurf/);
  assert.match(proxySetup, /local proxy command/);
  assert.match(proxySetup, /Requires \[Node\.js with npm\]/);
  assert.match(proxySetup, /spawn npx ENOENT/);
});

test("Linear keeps a proxy fallback with the current endpoint for other clients", () => {
  assert.deepEqual(linear.configuration, {
    command: "npx",
    args: ["-y", "mcp-remote", "https://mcp.linear.app/mcp"],
  });
  const directory = mkdtempSync(path.join(tmpdir(), "mcp-registry-test-"));
  const configPath = path.join(directory, "config.json");
  try {
    const existingServer = { command: "example", args: ["existing"] };
    writeFileSync(configPath, JSON.stringify({ theme: "dark", mcpServers: { existing: existingServer } }));
    writeMCPConfig({ config: { path: configPath } }, { mcpServers: { linear: linear.configuration } });
    assert.deepEqual(JSON.parse(readFileSync(configPath, "utf8")), {
      theme: "dark",
      mcpServers: { existing: existingServer, linear: linear.configuration },
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("ElevenLabs uses the maintained hosted server", () => {
  assert.equal(elevenlabs.remoteUrl, "https://api.elevenlabs.io/v1/mcp");
  assert.equal(getRaycastServer(elevenlabs).url, "https://api.elevenlabs.io/v1/mcp");
  assert.deepEqual(elevenlabs.configuration, {
    command: "npx",
    args: ["-y", "mcp-remote", "https://api.elevenlabs.io/v1/mcp"],
  });
});

test("Gumlet installs over HTTP with a replaceable API key header", () => {
  const gumlet = OFFICIAL_ENTRIES.find((entry) => entry.name === "gumlet");
  assert.ok(gumlet);
  assert.equal(gumlet.remoteUrl, "https://mcp.gumlet.com/mcp/v1");
  assert.deepEqual(getRaycastServer(gumlet), {
    name: "Gumlet",
    description: gumlet.description,
    transport: "sse",
    url: "https://mcp.gumlet.com/mcp/v1",
    headers: { GUMLET_API_KEY: "YOUR_GUMLET_API_KEY" },
  });
  assert.deepEqual(gumlet.configuration.env, { GUMLET_API_KEY: "YOUR_GUMLET_API_KEY" });
  assert.match(getSetupMarkdown(gumlet), /Replace placeholder values in the HTTP headers/);
  assert.match(getSetupMarkdown(gumlet), /Node\.js is not required in Raycast/);
});

test("archived or missing built-in servers are not offered", () => {
  const names = new Set(OFFICIAL_ENTRIES.map((entry) => entry.name));
  for (const name of ["e2b", "google-drive", "shopify-dev"]) {
    assert.equal(names.has(name), false, `${name} should not remain in the built-in registry`);
  }
});

test("Scrapewise installs with headerless native HTTP and keeps its Bearer proxy fallback", () => {
  const scrapewise = OFFICIAL_ENTRIES.find((entry) => entry.name === "scrapewise");
  assert.ok(scrapewise);
  assert.equal(scrapewise.remoteUrl, "https://mcp.scrapewise.ai/mcp");
  assert.deepEqual(getRaycastServer(scrapewise), {
    name: "Scrapewise",
    description: scrapewise.description,
    transport: "sse",
    url: "https://mcp.scrapewise.ai/mcp",
  });
  assert.deepEqual(scrapewise.configuration, {
    command: "npx",
    args: [
      "-y",
      "mcp-remote",
      "https://mcp.scrapewise.ai/mcp",
      "--header",
      "Authorization: Bearer YOUR_SCRAPEWISE_API_KEY",
    ],
  });
  assert.deepEqual(getAccessories(scrapewise), [{ icon: "globe", tooltip: "HTTP" }]);
  const [raycastSetup, proxySetup] = getSetupMarkdown(scrapewise).split("## Other clients");
  assert.match(raycastSetup, /Complete sign-in when prompted/);
  assert.match(raycastSetup, /Node\.js is not required in Raycast/);
  assert.match(proxySetup, /Requires \[Node\.js with npm\]/);
});

test("Image-only setup shows the credential page separately from the installed configuration", () => {
  const entry = OFFICIAL_ENTRIES.find((item) => item.name === "ace-gpt-image");
  const server = getRaycastServer(entry);
  assert.equal(server.transport, "stdio");
  assert.equal(server.command, "uvx");
  assert.deepEqual(server.args.slice(-2), ["--profile", "gpt-image"]);
  assert.ok(server.env.ACEDATACLOUD_API_TOKEN);
  assert.ok(getSetupMarkdown(entry).includes(`[Get an API key](${entry.apiKeyUrl})`));
  assert.ok(!JSON.stringify(server).includes(entry.apiKeyUrl));
});

test("built-in searches find product titles and the providers named in descriptions", () => {
  const aceEntries = OFFICIAL_ENTRIES.filter((entry) => entry.homepage?.startsWith("https://github.com/AceDataCloud/"));
  assert.equal(aceEntries.length, 27);
  assert.ok(aceEntries.every((entry) => matchesRegistrySearch(entry, " ACE DATA CLOUD ")));
  const suno = aceEntries.find((entry) => entry.title === "Suno");
  assert.ok(suno);
  assert.ok(matchesRegistrySearch(suno, "suno"));
  assert.ok(matchesRegistrySearch(elevenlabs, "elevenlabs"));
  assert.ok(matchesRegistrySearch(elevenlabs, "knowledge bases"));
  assert.ok(!matchesRegistrySearch(elevenlabs, "ace data cloud"));
  assert.ok(!matchesRegistrySearch(suno, "no-such-provider-query"));
  assert.ok(matchesRegistrySearch({ title: "Test", description: undefined }));
});

test("Claude-Mem installs as a pinned local npx stdio server without credentials", () => {
  const entry = COMMUNITY_ENTRIES.find((item) => item.name === "claude-mem");
  assert.ok(entry);
  assert.ok(matchesRegistrySearch(entry, "claude-mem"));
  assert.ok(matchesRegistrySearch(entry, "persistent memory"));
  const server = getRaycastServer(entry);
  assert.equal(server.transport, "stdio");
  assert.equal(server.command, "npx");
  assert.deepEqual(server.args, ["-y", "claude-mem@17.18.1", "mcp"]);
  assert.equal(server.env, undefined);
  assert.ok(!("url" in server));
  assert.deepEqual(getAccessories(entry), [
    { icon: "https://svgl.app/library/nodejs.svg", tooltip: "Node.js (npx)" },
    { icon: "terminal", tooltip: "Standard Input/Output" },
  ]);
  const setup = getSetupMarkdown(entry);
  assert.match(setup, /Requires \[Node\.js with npm\]/);
  assert.match(setup, /spawn npx ENOENT/);
});
