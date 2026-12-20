// Reads machine names from ~/.ssh/config. Pure: the caller supplies the text and reads included files.
// The settings found here are for display and matching only. ssh itself applies the real config when we connect.

export type SshHost = { alias: string; hostName?: string; user?: string; port?: number };

type Setting = { key: "hostname" | "user" | "port"; value: string };
/** A run of settings and the conditions that must all hold: an Include inside a Host block needs both to match. */
type Block = { conditions: string[][]; settings: Setting[] };

const GIT_SERVICES = new Set([
  "github.com",
  "gitlab.com",
  "bitbucket.org",
  "ssh.dev.azure.com",
  "altssh.bitbucket.org",
]);
const MAX_INCLUDE_DEPTH = 16;

/** Splits a value into words, keeping quoted parts together. */
function words(value: string): string[] {
  return [...value.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
}

function matchesPattern(pattern: string, name: string): boolean {
  const source = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*+/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${source}$`).test(name);
}

/** ssh's rule: at least one pattern matches and no "!" pattern does. */
function matchesHost(patterns: string[], name: string): boolean {
  let hit = false;
  for (const p of patterns) {
    if (p.startsWith("!")) {
      if (matchesPattern(p.slice(1), name)) return false;
    } else if (matchesPattern(p, name)) hit = true;
  }
  return hit;
}

export function parseSshConfig(text: string, readInclude: (pattern: string) => string[]): SshHost[] {
  const blocks: Block[] = [];
  const aliases: string[] = [];

  const read = (input: string, outer: string[][], depth: number) => {
    let block: Block | undefined = { conditions: outer, settings: [] };
    blocks.push(block);
    for (const raw of input.split(/\r?\n/)) {
      const m = /^\s*([A-Za-z]+)(?:\s*=\s*|\s+)(.*?)\s*$/.exec(raw);
      if (!m) continue;
      const key = m[1].toLowerCase();
      const value = words(m[2]);
      if (!value.length) continue;
      if (key === "host") {
        block = { conditions: [...outer, value], settings: [] };
        blocks.push(block);
        for (const name of value) if (!/[*?!]/.test(name) && !aliases.includes(name)) aliases.push(name);
      } else if (key === "match") {
        // Match conditions can run commands, so they are never evaluated here.
        block = undefined;
      } else if (!block) continue;
      else if (key === "include") {
        if (depth >= MAX_INCLUDE_DEPTH) continue;
        const { conditions }: Block = block;
        for (const pattern of value) for (const file of readInclude(pattern)) read(file, conditions, depth + 1);
        // Later lines in this block come after the included ones, so they need a block of their own.
        block = { conditions, settings: [] };
        blocks.push(block);
      } else if (key === "hostname" || key === "user" || key === "port") block.settings.push({ key, value: value[0] });
    }
  };
  read(text, [], 0);

  return aliases.flatMap((alias) => {
    const found: Partial<Record<Setting["key"], string>> = {};
    for (const b of blocks) {
      if (!b.conditions.every((patterns) => matchesHost(patterns, alias))) continue;
      for (const s of b.settings) found[s.key] ??= s.value;
    }
    const hostName = found.hostname?.replace(/%h/g, alias);
    if (GIT_SERVICES.has((hostName ?? alias).toLowerCase())) return [];
    const port = /^\d{1,5}$/.test(found.port ?? "") ? Number(found.port) : undefined;
    return [{ alias, ...(hostName && { hostName }), ...(found.user && { user: found.user }), ...(port && { port }) }];
  });
}
