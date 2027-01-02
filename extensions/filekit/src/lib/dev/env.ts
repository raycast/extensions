export interface EnvEntry {
  key: string;
  value: string;
  line: number;
  sensitive: boolean;
  empty: boolean;
  duplicate: boolean;
}

const SENSITIVE =
  /(SECRET|TOKEN|PASSWORD|PASSWD|PWD|PRIVATE|API_?KEY|ACCESS_?KEY|CREDENTIAL|AUTH|SESSION|COOKIE|SALT|DSN|DATABASE_URL|_KEY$)/i;

/** Parses a .env file: KEY=value, optional "export", quotes, inline comments on unquoted values. */
export function parseEnv(text: string): { entries: EnvEntry[]; invalidLines: number[] } {
  const entries: EnvEntry[] = [];
  const invalidLines: number[] = [];
  const seen = new Set<string>();
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(raw);
    if (!m) {
      invalidLines.push(i + 1);
      continue;
    }
    let value = m[2];
    const q = value[0];
    if ((q === '"' || q === "'" || q === "`") && value.lastIndexOf(q) > 0) {
      value = value.slice(1, value.lastIndexOf(q));
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    const duplicate = seen.has(m[1]);
    seen.add(m[1]);
    entries.push({ key: m[1], value, line: i + 1, sensitive: SENSITIVE.test(m[1]), empty: value === "", duplicate });
  }
  return { entries, invalidLines };
}

/** Never shows the value: only its length, and the first character for non-sensitive keys. */
export function redact(entry: EnvEntry): string {
  if (entry.empty) return "(empty)";
  const len = [...entry.value].length;
  if (entry.sensitive) return `•••••••• (${len} chars)`;
  return `${[...entry.value][0]}••••••• (${len} chars)`;
}

/** A shareable .env.example: same keys and comments, no values. */
export function envExample(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => {
      const m = /^(\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*=).*$/.exec(l);
      return m ? m[1] : l;
    })
    .join("\n");
}
