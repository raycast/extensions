type Scalar = string | number | boolean;
type JsonObject = Record<string, unknown>;

const LONG_TEXT = 80;
const MAX_ROWS = 25;
const MAX_COLUMNS = 5;
const SPECIAL_KEYS = new Set(["image", "findings", "errors", "notes", "scoring", "grade", "score", "verdict"]);
const SEVERITY_ICONS: Record<string, string> = {
  critical: "🔴",
  high: "🔴",
  error: "🔴",
  warning: "🟠",
  medium: "🟠",
  low: "🟡",
  info: "🔵",
  pass: "🟢",
};

function isScalar(value: unknown): value is Scalar {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function label(key: string): string {
  const text = key.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatScalar(value: Scalar): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

/** Checked sites control this text, so no Markdown or HTML in it may take effect. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&");
}

export function code(text: string): string {
  return `\`\` ${text.replace(/\r?\n/g, " ").replace(/\|/g, "\\|")} \`\``;
}

const SAFE_IMAGE = /^image\/(png|jpeg|webp)$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function cell(value: unknown): string {
  let text = "";
  if (isScalar(value)) {
    text = formatScalar(value);
  } else if (Array.isArray(value)) {
    text = value.filter(isScalar).map(formatScalar).join(", ");
  } else if (isObject(value)) {
    text = Object.entries(value)
      .filter(([, v]) => isScalar(v))
      .map(([k, v]) => `${label(k)}: ${formatScalar(v as Scalar)}`)
      .join("; ");
  }
  return escapeMarkdown(text.replace(/\r?\n/g, " ")) || "—";
}

function table(rows: JsonObject[]): string[] {
  const columns: string[] = [];
  for (const row of rows.slice(0, 5)) {
    for (const [key, value] of Object.entries(row)) {
      if (columns.length >= MAX_COLUMNS) break;
      if (!columns.includes(key) && (isScalar(value) || Array.isArray(value))) columns.push(key);
    }
  }
  if (columns.length === 0) return [];
  const lines = [
    `| ${columns.map(label).join(" | ")} |`,
    `| ${columns.map(() => "---").join(" | ")} |`,
    ...rows.slice(0, MAX_ROWS).map((row) => `| ${columns.map((c) => cell(row[c])).join(" | ")} |`),
  ];
  if (rows.length > MAX_ROWS) lines.push("", `…and ${rows.length - MAX_ROWS} more`);
  return lines;
}

function objectLines(value: JsonObject): string[] {
  return Object.entries(value)
    .filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => `- **${label(k)}:** ${cell(v)}`);
}

function dnsRecordLines(records: JsonObject[]): string[] {
  const answer = (side: unknown) => {
    if (!isObject(side)) return "—";
    const values = Array.isArray(side.records)
      ? side.records.filter(isObject).map((r) => code(String(r.data ?? "")))
      : [];
    return values.length ? values.join("<br>") : escapeMarkdown(String(side.status ?? "—"));
  };
  const plain = (value: unknown) => (value === undefined || value === null ? "—" : escapeMarkdown(String(value)));
  const ttl = (side: unknown) => {
    const first = isObject(side) && Array.isArray(side.records) ? side.records.find(isObject) : undefined;
    return first && first.ttl !== undefined ? String(first.ttl) : "—";
  };
  return [
    "| Type | Resolver | Name servers | TTL | Match |",
    "| --- | --- | --- | --- | --- |",
    ...records.map(
      (r) =>
        `| ${plain(r.type)} | ${answer(r.recursive)} | ${answer(r.authoritative)} | ${ttl(r.authoritative)} | ${plain(r.comparison)} |`,
    ),
  ];
}

export function toMarkdown(title: string, target: string, data: JsonObject): string {
  const lines: string[] = [`# ${title}`, "", code(target), ""];
  const text = (value: unknown) => escapeMarkdown(String(value));

  const headline: string[] = [];
  if (isScalar(data.grade)) headline.push(`**Grade ${text(data.grade)}**`);
  if (typeof data.score === "number") headline.push(`Score ${data.score}/100`);
  if (isScalar(data.verdict)) headline.push(`Verdict: **${text(formatScalar(data.verdict))}**`);
  if (headline.length) lines.push(headline.join(" · "), "");

  if (
    typeof data.image === "string" &&
    typeof data.mime_type === "string" &&
    SAFE_IMAGE.test(data.mime_type) &&
    BASE64.test(data.image)
  ) {
    lines.push(`![Screenshot](data:${data.mime_type};base64,${data.image})`, "");
  }

  const findings = Array.isArray(data.findings) ? data.findings.filter(isObject) : [];
  if (findings.length) {
    lines.push("## Findings", "");
    for (const finding of findings) {
      const icon = SEVERITY_ICONS[String(finding.severity ?? "").toLowerCase()] ?? "⚪";
      const name = text(finding.title ?? finding.id ?? "Finding");
      lines.push(`- ${icon} **${name}**${finding.detail ? `: ${text(finding.detail)}` : ""}`);
      if (finding.fix) lines.push(`  - Fix: ${text(finding.fix)}`);
    }
    lines.push("");
  }

  for (const [key, value] of Object.entries(data)) {
    if (SPECIAL_KEYS.has(key) || value === null || value === undefined) continue;
    if (typeof value === "string" && value.length > LONG_TEXT) {
      lines.push(`**${label(key)}:** ${text(value)}`, "");
      continue;
    }
    if (isScalar(value)) continue;

    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      const objects = value.filter(isObject);
      let body: string[];
      if (key === "records" && objects.some((r) => "recursive" in r || "authoritative" in r)) {
        body = dnsRecordLines(objects);
      } else if (objects.length) {
        body = table(objects);
      } else {
        body = value
          .filter(isScalar)
          .slice(0, MAX_ROWS * 2)
          .map((v) => `- ${text(formatScalar(v))}`);
      }
      if (body.length) lines.push(`## ${label(key)}`, "", ...body, "");
      continue;
    }

    if (isObject(value)) {
      const body = objectLines(value);
      if (body.length) lines.push(`## ${label(key)}`, "", ...body, "");
    }
  }

  for (const key of ["notes", "errors"]) {
    const list = Array.isArray(data[key]) ? (data[key] as unknown[]) : [];
    if (!list.length) continue;
    lines.push(`## ${label(key)}`, "", ...list.map((item) => `- ${isScalar(item) ? text(item) : cell(item)}`), "");
  }

  return lines.join("\n");
}

export function metadataFields(data: JsonObject): { title: string; text: string }[] {
  return Object.entries(data)
    .filter(([key, value]) => !SPECIAL_KEYS.has(key) && isScalar(value) && String(value).length <= LONG_TEXT)
    .slice(0, 14)
    .map(([key, value]) => ({ title: label(key), text: formatScalar(value as Scalar) }));
}

export function rawJson(data: JsonObject): string {
  const copy: JsonObject = { ...data };
  if (typeof copy.image === "string") copy.image = `<${copy.image.length} base64 characters>`;
  return JSON.stringify(copy, null, 2);
}
