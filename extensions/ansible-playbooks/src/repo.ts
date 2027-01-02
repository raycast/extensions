import { existsSync, readFileSync, readdirSync } from "fs";
import { homedir } from "os";
import { join, resolve } from "path";

export interface Playbook {
  file: string;
  path: string;
  description: string;
  tags: string[];
}
export interface Shortcut {
  title: string;
  args: string[];
}

export const expand = (p: string) => p.replace(/^~(?=\/|$)/, homedir());
const read = (p: string) => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return "";
  }
};

/** The inventory passed with -i, or undefined if ansible.cfg decides. */
export function inventoryOption(repo: string, preference?: string): string | undefined {
  return preference?.trim() || (existsSync(join(repo, "hosts")) ? "hosts" : undefined);
}

export function playbooks(repo: string, dir: string): Playbook[] {
  const readme = read(join(repo, "README.md"));
  const described = new Map<string, string>();
  for (const m of readme.matchAll(/^\| `([\w.-]+\.ya?ml)` \| (.+?) \|$/gm)) described.set(m[1], m[2].replace(/`/g, ""));

  // Also take tags from the README sections "### <playbook>.yml" (first table column)
  const documented = new Map<string, string[]>();
  for (const section of readme.split(/^### /m).slice(1)) {
    const file = section.match(/^([\w.-]+\.ya?ml)/)?.[1];
    const table = section.match(/^\| Tag \|.*\n\|[-| ]+\n((?:\|.*\n?)+)/m)?.[1];
    if (!file || !table) continue;
    const cells = table.split("\n").map((row) => row.split("|")[1] ?? "");
    documented.set(
      file,
      cells.flatMap((cell) => [...cell.matchAll(/`([\w-]+)`/g)].map((m) => m[1])),
    );
  }

  return (
    readdirSync(join(repo, dir))
      .filter((f) => /\.ya?ml$/.test(f))
      // Skips other YAML files such as requirements.yml
      .filter((f) => /^(- |\s+)(hosts|(ansible\.builtin\.)?import_playbook):/m.test(read(join(repo, dir, f))))
      .sort()
      .map((file) => {
        const path = join(repo, dir, file);
        const text = read(path);
        // Without a README entry: first comment line (other than the file name), else the first play's name
        const comment = text
          .split("\n")
          .find((l) => /^# \S/.test(l) && !l.includes(file))
          ?.slice(2);
        const name = text.match(/^- name: (.+)$/m)?.[1];
        const tags = new Set<string>(documented.get(file));
        for (const m of text.matchAll(/^\s*tags:\s*\[([^\]]*)\]/gm))
          m[1]
            .split(",")
            .map((t) => t.trim())
            .filter((t) => /^[\w-]+$/.test(t) && t !== "always")
            .forEach((t) => tags.add(t));
        return { file, path, description: described.get(file) ?? comment ?? name ?? "", tags: [...tags] };
      })
  );
}

/** README shortcuts may only call these, never another program or a script in the repository. */
const ANSIBLE_BINARIES = ["ansible", "ansible-playbook", "ansible-inventory", "ansible-galaxy", "ansible-lint"];

export function shortcuts(repo: string): Shortcut[] {
  const block = read(join(repo, "README.md")).match(/## Shortcuts\s+```bash\n([\s\S]*?)```/)?.[1] ?? "";
  const result: Shortcut[] = [];
  let title = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("# ")) title = line.slice(2);
    else if (line.startsWith("ansible")) {
      const args = parseArguments(line);
      if (args && ANSIBLE_BINARIES.includes(args[0])) result.push({ title: title || line, args });
    }
  }
  return result;
}

/** Names from an INI inventory only: groups and hosts, no variables. */
export function inventory(repo: string, option?: string): { groups: string[]; hosts: string[] } {
  const configured =
    option ??
    read(join(repo, "ansible.cfg"))
      .match(/^inventory\s*=\s*([^,\n]+)/m)?.[1]
      .trim();
  const groups = new Set<string>();
  const hosts = new Set<string>();
  let isHostSection = true;
  for (const raw of configured ? read(resolve(repo, expand(configured))).split("\n") : []) {
    const line = raw.trim();
    const section = line.match(/^\[([\w.-]+)(:\w+)?\]/);
    if (section) {
      groups.add(section[1]);
      isHostSection = !section[2];
      continue;
    }
    // Accepts "host:port"; any other colon after the name means YAML, which is not parsed
    const host = line.match(/^([A-Za-z0-9][\w.-]*)(:\d+)?(\s|$)/);
    if (host && isHostSection) hosts.add(host[1]);
  }
  return { groups: [...groups], hosts: [...hosts] };
}

/** Quotes an argument for display and for typing into a terminal. */
export const quote = (s: string) => (/^[\w./:@,+-][\w./:=@,+-]*$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
export const commandLine = (args: string[]) => args.map(quote).join(" ");
export const inRepo = (repo: string, args: string[]) => `cd ${quote(repo)} && ${commandLine(args)}`;

/**
 * Splits a README command into arguments without a shell. Returns undefined for lines that need one
 * (pipes, redirects, variables, command substitution) or have an unclosed quote.
 */
export function parseArguments(line: string): string[] | undefined {
  const args: string[] = [];
  const token =
    /\s+|#.*$|((?:'[^']*'|"[^"$`\\]*"|\\.|[^\s'"\\|&;<>()$`#])(?:'[^']*'|"[^"$`\\]*"|\\.|[^\s'"\\|&;<>()$`])*)/y;
  while (token.lastIndex < line.length) {
    const match = token.exec(line);
    if (!match) return undefined;
    if (match[1])
      args.push(
        match[1].replace(/'([^']*)'|"([^"]*)"|\\(.)/g, (_, single, double, escaped) => single ?? double ?? escaped),
      );
  }
  return args;
}

export interface CommandOptions {
  inventory?: string;
  limit?: string;
  tag?: string;
  dryRun?: boolean;
}

export const command = (path: string, options: CommandOptions = {}) => [
  "ansible-playbook",
  ...(options.inventory ? ["-i", options.inventory] : []),
  path,
  ...(options.tag ? ["--tags", options.tag] : []),
  ...(options.limit ? ["--limit", options.limit] : []),
  ...(options.dryRun ? ["--check", "--diff"] : []),
];

/** Only commands that cannot change anything run without confirmation. */
export const isReadOnly = ([binary, ...args]: string[]) =>
  (binary === "ansible" || binary === "ansible-playbook") &&
  (args.includes("--check") || (binary === "ansible" && args[args.indexOf("-m") + 1] === "ping"));
