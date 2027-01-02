import assert from "node:assert/strict";
import test from "node:test";
import {
  claudeCommand,
  codexCommand,
  vscodeInstallLink,
  kiroConfig,
  kiroLink,
  parseEnvLines,
  parseServer,
  tokenize,
} from "../src/mcp.ts";

test("tokenize handles quoted and escaped arguments", () => {
  assert.deepEqual(tokenize(`npx -y 'some package' --label \"two words\"`), ["npx", "-y", "some package", "--label", "two words"]);
  assert.throws(() => tokenize(`node 'unfinished`), /Unclosed quote/);
  assert.throws(() => tokenize("node trailing\\"), /incomplete escape/);
});

test("parseServer reports empty and malformed commands", () => {
  assert.deepEqual(parseServer("  "), { error: "Enter an MCP server command or URL." });
  assert.deepEqual(parseServer("API_KEY=value"), { error: "No command found after environment variables." });
  assert.deepEqual(parseServer("node 'unfinished"), { error: "Unclosed quote in command." });
});

test("parseServer accepts valid HTTP URLs and rejects malformed or unsupported URLs", () => {
  assert.deepEqual(parseServer("https://mcp.example.com/mcp"), {
    kind: "http",
    name: "example",
    args: [],
    env: {},
    url: "https://mcp.example.com/mcp",
  });
  assert.deepEqual(parseServer("https://mcp.example.com/mcp extra"), {
    error: "Enter a URL by itself; HTTP servers do not use command arguments.",
  });
  assert.deepEqual(parseServer("ftp://mcp.example.com"), {
    error: "Only HTTP and HTTPS server URLs are supported. Enter a command for a local server.",
  });
});

test("parseServer parses environment prefixes and infers the package name", () => {
  assert.deepEqual(parseServer(`API_KEY='secret value' npx -y @scope/mcp-server-demo@1.2.0`), {
    kind: "stdio",
    name: "demo",
    command: "npx",
    args: ["-y", "@scope/mcp-server-demo@1.2.0"],
    env: { API_KEY: "secret value" },
  });
});

test("parseEnvLines accepts assignments and rejects invalid lines or quotes", () => {
  assert.deepEqual(parseEnvLines(`# note\nexport API_KEY=abc\nNAME='two words'`), {
    env: { API_KEY: "abc", NAME: "two words" },
  });
  assert.deepEqual(parseEnvLines("NOT AN ASSIGNMENT"), {
    error: "Invalid environment variable on line 1. Use KEY=value.",
  });
  assert.deepEqual(parseEnvLines(`TOKEN="unfinished`), {
    error: "Unclosed quote in environment variable on line 1.",
  });
});

test("Claude command shell-quotes names, arguments, and environment values", () => {
  const parsed = parseServer(`API_KEY='a b' node 'path with spaces/server.js' --label \"O'Reilly\"`);
  assert.ok("kind" in parsed);
  if (!("kind" in parsed)) return;
  assert.equal(
    claudeCommand(parsed, "project"),
    `claude mcp add --scope project --env 'API_KEY=a b' server -- node 'path with spaces/server.js' --label 'O'\\''Reilly'`,
  );
});

test("Kiro and VS Code/Copilot install links plus Claude/Codex commands preserve stdio and HTTP values", () => {
  const local = parseServer("API_KEY=value node server.js --safe", "sample-server");
  assert.ok("kind" in local);
  if (!("kind" in local)) return;
  assert.deepEqual(kiroConfig(local), {
    command: "node",
    args: ["server.js", "--safe"],
    disabled: false,
    autoApprove: [],
    env: { API_KEY: "value" },
  });
  const vscodeLink = vscodeInstallLink(local);
  assert.match(vscodeLink, /^https:\/\/vscode\.dev\/redirect\?url=/);
  const vscodeDeepLink = new URL(vscodeLink).searchParams.get("url");
  assert.ok(vscodeDeepLink?.startsWith("vscode:mcp/install?"));
  const vscodePayload = JSON.parse(decodeURIComponent(vscodeDeepLink!.split("?")[1]!));
  assert.deepEqual(vscodePayload, {
    name: "sample-server",
    type: "stdio",
    command: "node",
    args: ["server.js", "--safe"],
    env: { API_KEY: "value" },
  });
  assert.equal(codexCommand(local), "codex mcp add sample-server --env API_KEY=value -- node server.js --safe");
  const remote = parseServer("https://mcp.example.com/mcp", "remote");
  assert.ok("kind" in remote);
  if (!("kind" in remote)) return;
  const remoteVscodeLink = vscodeInstallLink(remote);
  const remoteDeepLink = new URL(remoteVscodeLink).searchParams.get("url");
  const remotePayload = JSON.parse(decodeURIComponent(remoteDeepLink!.split("?")[1]!));
  assert.deepEqual(remotePayload, { name: "remote", type: "http", url: "https://mcp.example.com/mcp" });
  assert.equal(codexCommand(remote), "codex mcp add remote --url https://mcp.example.com/mcp");
  assert.match(kiroLink(remote), /^https:\/\/kiro\.dev\/launch\/mcp\/add\?/);
});
