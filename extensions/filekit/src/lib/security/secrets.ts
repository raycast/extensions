import { open, stat } from "node:fs/promises";
import { basename } from "node:path";
import { looksBinary } from "../actions/paths";
import { walk } from "../scan/walk";

/**
 * Likely secrets and personal data in text. This is a safety net, not a guarantee: it finds common
 * formats and long random-looking values assigned to names like KEY, SECRET or TOKEN.
 */
export interface SecretRule {
  id: string;
  label: string;
  severity: "high" | "medium" | "low";
  pattern: RegExp;
  /** Which capture group is the secret itself (default: the whole match). */
  group?: number;
  /** Extra check on the matched value. */
  verify?: (value: string) => boolean;
  /** Personal data rather than a credential (used by redaction, off for secret scans by default). */
  personal?: boolean;
}

/** Shannon entropy in bits per character. Random keys score high (> 3.5); words and repeats score low. */
export function entropy(value: string): number {
  const counts = new Map<string, number>();
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / value.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Luhn checksum, so random 16-digit numbers aren't reported as card numbers. */
export function luhn(digits: string): boolean {
  const d = digits.replace(/\D/g, "");
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i += 1) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

const PLACEHOLDER =
  /^(x+|\*+|0+|changeme|change_me|your[-_a-z]*|example|placeholder|dummy|test|secret|password|null|none|todo|<.*>|\$\{.*\}|\{\{.*\}\})$/i;

export const SECRET_RULES: SecretRule[] = [
  {
    id: "private-key",
    label: "Private key",
    severity: "high",
    pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY(?: BLOCK)?-----/g,
  },
  {
    id: "aws-access-key",
    label: "AWS access key",
    severity: "high",
    pattern: /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/g,
    group: 1,
  },
  {
    id: "aws-secret",
    label: "AWS secret key",
    severity: "high",
    pattern: /aws.{0,20}?(?:secret|private).{0,20}?['"=:\s]([A-Za-z0-9/+]{40})\b/gi,
    group: 1,
  },
  {
    id: "github-token",
    label: "GitHub token",
    severity: "high",
    pattern: /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/g,
    group: 1,
  },
  { id: "gitlab-token", label: "GitLab token", severity: "high", pattern: /\b(glpat-[A-Za-z0-9_-]{20,})\b/g, group: 1 },
  {
    id: "slack-token",
    label: "Slack token",
    severity: "high",
    pattern: /\b(xox[abposr]-[A-Za-z0-9-]{10,})\b/g,
    group: 1,
  },
  {
    id: "slack-webhook",
    label: "Slack webhook",
    severity: "high",
    pattern: /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/g,
  },
  {
    id: "stripe-key",
    label: "Stripe secret key",
    severity: "high",
    pattern: /\b((?:sk|rk)_live_[A-Za-z0-9]{20,})\b/g,
    group: 1,
  },
  {
    id: "google-api-key",
    label: "Google API key",
    severity: "high",
    pattern: /\b(AIza[0-9A-Za-z_-]{35})\b/g,
    group: 1,
  },
  {
    id: "openai-key",
    label: "OpenAI API key",
    severity: "high",
    pattern: /\b(sk-(?:proj-)?[A-Za-z0-9_-]{32,})\b/g,
    group: 1,
  },
  {
    id: "anthropic-key",
    label: "Anthropic API key",
    severity: "high",
    pattern: /\b(sk-ant-[A-Za-z0-9_-]{32,})\b/g,
    group: 1,
  },
  { id: "npm-token", label: "npm token", severity: "high", pattern: /\b(npm_[A-Za-z0-9]{36})\b/g, group: 1 },
  {
    id: "jwt",
    label: "JSON Web Token",
    severity: "medium",
    pattern: /\b(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
    group: 1,
  },
  {
    id: "url-credentials",
    label: "Password in a URL",
    severity: "high",
    pattern: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:([^\s@/]{3,})@[^\s/]+/gi,
    group: 1,
    verify: (v) => !PLACEHOLDER.test(v),
  },
  {
    id: "assigned-secret",
    label: "Secret value",
    severity: "medium",
    pattern:
      /\b[A-Za-z0-9_.-]*(?:secret|token|api[_-]?key|access[_-]?key|passw(?:or)?d|pwd|auth|credential)[A-Za-z0-9_.-]*\s*[:=]\s*["']?([^\s"'`,;]{8,})/gi,
    group: 1,
    verify: (v) => !PLACEHOLDER.test(v) && !/^\$|^process\.env|^os\.environ|^env\(/.test(v) && entropy(v) >= 3,
  },
  {
    id: "email",
    label: "Email address",
    severity: "low",
    personal: true,
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    id: "card-number",
    label: "Card number",
    severity: "high",
    personal: true,
    pattern: /\b(?:\d[ -]?){12,18}\d\b/g,
    verify: luhn,
  },
  {
    id: "iban",
    label: "IBAN",
    severity: "medium",
    personal: true,
    pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g,
  },
  {
    id: "phone",
    label: "Phone number",
    severity: "low",
    personal: true,
    pattern: /(?<![\w.])\+\d{1,3}[ .-]?\(?\d{1,4}\)?(?:[ .-]?\d{2,4}){2,4}(?![\w.])/g,
  },
];

export interface SecretFinding {
  rule: string;
  label: string;
  severity: SecretRule["severity"];
  line: number;
  column: number;
  /** The line with the secret masked, trimmed to 160 characters. */
  preview: string;
  /** Character offsets of the secret in the text. */
  start: number;
  end: number;
}

/** "sk_live_abcdef123456" → "sk_l••••••••3456". Short values are fully masked. */
export function mask(value: string): string {
  if (value.length <= 8) return "•".repeat(value.length);
  const keep = Math.min(4, Math.floor(value.length / 6));
  return `${value.slice(0, keep)}${"•".repeat(Math.min(16, value.length - keep * 2))}${value.slice(-keep)}`;
}

export function scanText(text: string, options: { personal?: boolean; rules?: SecretRule[] } = {}): SecretFinding[] {
  const rules = (options.rules ?? SECRET_RULES).filter((r) => options.personal || !r.personal);
  const findings: SecretFinding[] = [];
  const taken: [number, number][] = [];
  const lineStarts = [0];
  for (let i = 0; i < text.length; i += 1) if (text[i] === "\n") lineStarts.push(i + 1);
  const lineOf = (offset: number) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  for (const rule of rules) {
    rule.pattern.lastIndex = 0;
    for (const m of text.matchAll(rule.pattern)) {
      const value = rule.group ? m[rule.group] : m[0];
      if (!value || (rule.verify && !rule.verify(value))) continue;
      const start = (m.index ?? 0) + (rule.group ? m[0].indexOf(value) : 0);
      const end = start + value.length;
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      taken.push([start, end]);
      const line = lineOf(start);
      const lineText = text.slice(
        lineStarts[line],
        lineStarts[line + 1] !== undefined ? lineStarts[line + 1] - 1 : undefined,
      );
      const col = start - lineStarts[line];
      const masked = `${lineText.slice(0, col)}${mask(value)}${lineText.slice(col + value.length)}`;
      findings.push({
        rule: rule.id,
        label: rule.label,
        severity: rule.severity,
        line: line + 1,
        column: col + 1,
        preview: masked.trim().slice(0, 160),
        start,
        end,
      });
    }
  }
  return findings.sort((a, b) => a.start - b.start);
}

/** Text with every finding (or every custom term) replaced by a block, for safe sharing. */
export function redactText(
  text: string,
  options: { auto?: boolean; personal?: boolean; terms?: string[] } = {},
): { text: string; count: number } {
  const ranges =
    options.auto === false
      ? []
      : scanText(text, { personal: options.personal ?? true }).map((f) => [f.start, f.end] as [number, number]);
  for (const term of options.terms ?? []) {
    if (!term) continue;
    const lower = text.toLowerCase();
    const t = term.toLowerCase();
    for (let i = lower.indexOf(t); i >= 0; i = lower.indexOf(t, i + t.length)) ranges.push([i, i + t.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let out = "";
  let pos = 0;
  let count = 0;
  for (const [a, b] of ranges) {
    if (a < pos) continue;
    out += `${text.slice(pos, a)}[REDACTED]`;
    pos = b;
    count += 1;
  }
  return { text: out + text.slice(pos), count };
}

export interface FileFindings {
  path: string;
  findings: SecretFinding[];
}

export const SECRET_SCAN_LIMIT = 2 * 1024 * 1024;
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".svn",
  ".hg",
  "Pods",
  "DerivedData",
  ".venv",
  "venv",
  "__pycache__",
  "dist",
  "build",
  ".next",
]);

/** Text of a file if it's text and not too large; undefined otherwise. */
export async function readSmallText(path: string, limit = SECRET_SCAN_LIMIT): Promise<string | undefined> {
  const info = await stat(path).catch(() => undefined);
  if (!info?.isFile() || info.size > limit || info.size === 0) return undefined;
  const handle = await open(path, "r");
  try {
    const buf = Buffer.alloc(info.size);
    await handle.read(buf, 0, info.size, 0);
    return looksBinary(buf.subarray(0, 8192)) ? undefined : buf.toString("utf8");
  } finally {
    await handle.close();
  }
}

/**
 * Scans files and folders (dependencies and build output are skipped, hidden files like .env are not).
 * Returns only files with findings.
 */
export async function scanPaths(
  paths: string[],
  options: { personal?: boolean; signal?: AbortSignal; onProgress?: (files: number) => void; maxFiles?: number } = {},
): Promise<{ files: FileFindings[]; scanned: number }> {
  const out: FileFindings[] = [];
  let scanned = 0;
  const maxFiles = options.maxFiles ?? 20_000;
  const check = async (path: string) => {
    const text = await readSmallText(path).catch(() => undefined);
    scanned += 1;
    if (scanned % 50 === 0) options.onProgress?.(scanned);
    if (!text) return;
    const findings = scanText(text, { personal: options.personal });
    if (findings.length) out.push({ path, findings });
  };
  for (const p of paths) {
    const info = await stat(p).catch(() => undefined);
    if (!info) continue;
    if (!info.isDirectory()) {
      await check(p);
      continue;
    }
    for await (const e of walk(p, { includeHidden: true, skipDirs: SKIP_DIRS, signal: options.signal })) {
      if (e.isDir || e.isLink) continue;
      if (scanned >= maxFiles) break;
      await check(e.path);
    }
  }
  const rank = { high: 0, medium: 1, low: 2 };
  out.sort(
    (a, b) =>
      Math.min(...a.findings.map((f) => rank[f.severity])) - Math.min(...b.findings.map((f) => rank[f.severity])) ||
      basename(a.path).localeCompare(basename(b.path)),
  );
  return { files: out, scanned };
}
