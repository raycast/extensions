export type McpConfig =
  | { command: string; args?: string[]; env?: Record<string, string>; disabled: boolean; autoApprove: string[] }
  | { url: string; disabled: boolean; autoApprove: string[] };

export interface ParsedServer {
  kind: "stdio" | "http";
  name: string;
  command?: string;
  args: string[];
  env: Record<string, string>;
  url?: string;
}

/** Minimal POSIX-like tokenizer: handles single/double quotes and backslash escapes. */
export function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let cur = "";
  let has = false;
  let quote: "'" | '"' | null = null;
  const s = input.replace(/\\\r?\n/g, " ");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === "\\" && quote === '"' && i + 1 < s.length && /["\\$`]/.test(s[i + 1])) cur += s[++i];
      else cur += c;
    } else if (c === "'" || c === '"') {
      quote = c;
      has = true;
    } else if (c === "\\" && i + 1 < s.length) {
      cur += s[++i];
      has = true;
    } else if (/\s/.test(c)) {
      if (has || cur) tokens.push(cur);
      cur = "";
      has = false;
    } else {
      cur += c;
      has = true;
    }
  }
  if (quote) throw new Error("Unclosed quote in command.");
  if (s.endsWith("\\")) throw new Error("Command ends with an incomplete escape.");
  if (has || cur) tokens.push(cur);
  return tokens;
}

function cleanName(raw: string): string {
  let n = raw.toLowerCase();
  n = n.replace(/^@[^/]+\//, "");
  n = n.replace(/@[^@/]*$/, ""); // version
  n = n.replace(/\.(git|py|js|ts|mjs)$/, "");
  n = n.replace(/^(mcp-server-|server-|mcp-)/, "").replace(/(-mcp-server|-server|-mcp|_mcp_server|_mcp)$/, "");
  n = n.replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return n || "mcp-server";
}

function nameFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^(www|mcp|api)\./, "");
    const parts = host.split(".");
    return cleanName(parts.length > 2 ? parts[parts.length - 3] === "mcp" ? parts[parts.length - 2] : parts[0] : parts[0]);
  } catch {
    return "mcp-server";
  }
}

function nameFromCommand(command: string, args: string[]): string {
  const base = command.split("/").pop() ?? command;
  const runners = ["npx", "bunx", "uvx", "pipx", "pnpx", "deno"];
  const subRunners: Record<string, string[]> = { pnpm: ["dlx"], npm: ["exec"], yarn: ["dlx"], bun: ["x"], uv: ["tool", "run"] };
  let rest = args;
  if (subRunners[base]) {
    const sub = subRunners[base];
    if (!sub.every((s, i) => rest[i] === s)) return cleanName(base);
    rest = rest.slice(sub.length);
  } else if (base === "docker") {
    const imageIdx = rest.findIndex((a, i) => i > 0 && !a.startsWith("-") && rest[i - 1] !== "-e" && rest[i - 1] !== "--env" && rest[i - 1] !== "-v");
    const image = rest[imageIdx >= 0 ? imageIdx : 0];
    return cleanName((image ?? "docker").split("/").pop()!.split(":")[0]);
  } else if (!runners.includes(base)) {
    // Direct binary, e.g. `node ./server.js` or `neo4j-mcp --flag`
    if (["node", "python", "python3", "bun", "tsx", "ts-node", "uv"].includes(base)) {
      const script = args.find((a) => !a.startsWith("-"));
      if (script) return cleanName((script.split("/").pop() ?? script).replace(/\.[a-z]+$/, ""));
    }
    return cleanName(base);
  }
  const pkg = rest.find((a, i) => !a.startsWith("-") && !(i > 0 && rest[i - 1] === "--from"));
  const from = rest.indexOf("--from");
  return cleanName(pkg ?? (from >= 0 ? rest[from + 1] : base));
}

export function parseServer(input: string, nameOverride?: string): ParsedServer | { error: string } {
  const text = input.trim();
  if (!text) return { error: "Enter an MCP server command or URL." };
  let tokens: string[];
  try {
    tokens = tokenize(text);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Unable to parse the command." };
  }
  // Allow a shell prompt prefix such as `$ npx ...`.
  if (tokens[0] === "$") tokens = tokens.slice(1);
  if (!tokens.length) return { error: "Enter an MCP server command or URL." };

  if (/^https?:\/\//i.test(tokens[0])) {
    if (tokens.length !== 1) return { error: "Enter a URL by itself; HTTP servers do not use command arguments." };
    try {
      const url = new URL(tokens[0]);
      if (!url.hostname || !["http:", "https:"].includes(url.protocol)) throw new Error();
      return { kind: "http", name: nameOverride?.trim() || nameFromUrl(tokens[0]), args: [], env: {}, url: tokens[0] };
    } catch {
      return { error: "Enter a valid HTTP or HTTPS URL with a hostname." };
    }
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(tokens[0])) {
    return { error: "Only HTTP and HTTPS server URLs are supported. Enter a command for a local server." };
  }

  const env: Record<string, string> = {};
  while (tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[0])) {
    const t = tokens.shift()!;
    const i = t.indexOf("=");
    env[t.slice(0, i)] = t.slice(i + 1);
  }
  if (!tokens.length) return { error: "No command found after environment variables." };
  const [command, ...args] = tokens;
  return { kind: "stdio", name: nameOverride?.trim() || nameFromCommand(command, args), command, args, env };
}

function shQuote(s: string): string {
  if (s !== "" && /^[A-Za-z0-9_@%+=:,./-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export type ClaudeScope = "local" | "project" | "user";

export function claudeCommand(server: ParsedServer, scope: ClaudeScope = "user"): string {
  if (server.kind === "http") {
    return `claude mcp add --transport http --scope ${scope} ${shQuote(server.name)} ${shQuote(server.url!)}`;
  }
  const envFlags = Object.entries(server.env).map(([k, v]) => `--env ${shQuote(`${k}=${v}`)}`);
  return [`claude mcp add --scope ${scope}`, ...envFlags, shQuote(server.name), "--", shQuote(server.command!), ...server.args.map(shQuote)].join(" ");
}

export function kiroConfig(server: ParsedServer): McpConfig {
  if (server.kind === "http") return { url: server.url!, disabled: false, autoApprove: [] };
  const cfg: McpConfig = { command: server.command!, args: server.args, disabled: false, autoApprove: [] };
  if (Object.keys(server.env).length) cfg.env = server.env;
  return cfg;
}

export function kiroLink(server: ParsedServer): string {
  return `https://kiro.dev/launch/mcp/add?name=${encodeURIComponent(server.name)}&config=${encodeURIComponent(JSON.stringify(kiroConfig(server)))}`;
}

export type ParsedEnvLines = { env: Record<string, string> } | { error: string };

/** Parse KEY=value lines and report invalid entries instead of silently dropping them. */
export function parseEnvLines(text: string): ParsedEnvLines {
  const env: Record<string, string> = {};
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim().replace(/^export\s+/, "");
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) return { error: `Invalid environment variable on line ${index + 1}. Use KEY=value.` };
    let value = m[2].trim();
    if (value.startsWith("'") || value.startsWith('"')) {
      const quote = value[0];
      if (value.length < 2 || value[value.length - 1] !== quote) {
        return { error: `Unclosed quote in environment variable on line ${index + 1}.` };
      }
      value = value.slice(1, -1);
    } else if (value.includes("'") || value.includes('"')) {
      return { error: `Unexpected quote in environment variable on line ${index + 1}.` };
    }
    env[m[1]] = value;
  }
  return { env };
}

/** Build a shareable stable VS Code MCP install URL (also usable by GitHub Copilot in VS Code). */
export function vscodeInstallLink(server: ParsedServer): string {
  const config =
    server.kind === "http"
      ? { name: server.name, type: "http", url: server.url! }
      : {
          name: server.name,
          type: "stdio",
          command: server.command!,
          args: server.args,
          ...(Object.keys(server.env).length ? { env: server.env } : {}),
        };
  const vscodeUrl = `vscode:mcp/install?${encodeURIComponent(JSON.stringify(config))}`;
  return `https://vscode.dev/redirect?url=${encodeURIComponent(vscodeUrl)}`;
}

/** Build the OpenAI Codex CLI command for one stdio or HTTP server. */
export function codexCommand(server: ParsedServer): string {
  if (server.kind === "http") {
    return `codex mcp add ${shQuote(server.name)} --url ${shQuote(server.url!)}`;
  }
  const envFlags = Object.entries(server.env).map(([key, value]) => `--env ${shQuote(`${key}=${value}`)}`);
  const launcher = [shQuote(server.command!), ...server.args.map(shQuote)].join(" ");
  return [`codex mcp add ${shQuote(server.name)}`, ...envFlags, "--", launcher].join(" ");
}

