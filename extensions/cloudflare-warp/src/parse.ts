import { isIP } from "node:net";

export function parseStatus({ status, reason }: { status: string; reason?: unknown }) {
  if (!status || typeof status !== "string") throw new Error("Missing WARP status");
  // SettingsChanged can contain entire settings snapshots, including credentials.
  let summary = typeof reason === "string" ? reason : undefined;
  if (reason && typeof reason === "object") summary = Object.keys(reason)[0];
  return { status, reason: summary?.replaceAll(/([a-z])([A-Z])/g, "$1 $2") };
}

export function connectionAction(status: string) {
  switch (status.toLowerCase()) {
    case "connected":
    case "connecting": {
      return "disconnect";
    }
    case "disconnected": {
      return "connect";
    }
  }
}

export function parseTrace(text: string) {
  const fields = new Map(
    text
      .trim()
      .split(/\r?\n/)
      .map((line) => {
        const i = line.indexOf("=");
        return [line.slice(0, i), line.slice(i + 1)];
      }),
  );
  const ip = fields.get("ip");
  if (!ip || !isIP(ip)) throw new Error("No IP in Cloudflare response");
  return {
    ip,
    location: fields.get("loc"),
    colo: fields.get("colo"),
    warp: fields.get("warp"),
    gateway: fields.get("gateway"),
  };
}

export function subcommands(help: string) {
  const section = help.split(/^Commands:\s*$/m)[1]?.split(/^\S/m)[0] ?? "";
  const commands = [...section.matchAll(/^ {2}([\w-]+) +(.+)$/gm)]
    .map(([, name, description]) => ({ name, description }))
    .filter(({ name }) => name !== "help");
  // Some versions list additional groups only in the expanded help.
  const expanded = help.split(/^Subcommands:$/m)[1] ?? "";
  for (const [, name] of expanded.matchAll(/^([\w-]+):$/gm)) {
    if (name !== "help" && !commands.some((command) => command.name === name))
      commands.push({ name, description: "Additional commands" });
  }
  return commands;
}

// Split quoted CLI arguments without shell expansion or command substitution.
export function argumentsFrom(input: string) {
  const args: string[] = [];
  let quote = "",
    word = "",
    started = false,
    escaped = false;
  for (const char of input) {
    if (escaped) {
      word += char;
      escaped = false;
    } else if (char === "\\" && quote !== "'") escaped = true;
    else if (quote) {
      if (char === quote) quote = "";
      else word += char;
    } else if (char === '"' || char === "'") quote = char;
    else if (/\s/.test(char)) {
      if (started) args.push(word);
      word = "";
      started = false;
      continue;
    } else word += char;
    started = true;
  }
  if (quote || escaped) throw new Error("Close the quote or finish the escape sequence");
  if (started) args.push(word);
  return args;
}
