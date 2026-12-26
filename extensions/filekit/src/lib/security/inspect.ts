import { basename } from "node:path";
import { IMAGE_EXTENSIONS } from "../apps/catalog";
import { extensionOf } from "../filesystem/names";
import { readTags } from "../macos/tags";
import { listXattrs, readComment } from "../macos/metadata";
import { imageMetadata, isAudio, isVideo, mediaInfo } from "../media/kit";
import { pdfInfo } from "../pdf/kit";
import { runFile } from "../shell/run";

/** Something a file reveals about you or where it came from. */
export interface PrivacyFinding {
  kind: "location" | "device" | "person" | "software" | "origin" | "dates" | "notes";
  label: string;
  value: string;
  severity: "high" | "medium" | "low";
  /** Whether Sanitize removes it. */
  removable: boolean;
}

export interface PrivacyReport {
  path: string;
  findings: PrivacyFinding[];
}

const OFFICE = new Set(["docx", "xlsx", "pptx", "docm", "xlsm", "pptm"]);
const UNZIP = "/usr/bin/unzip";

function tagValue(xml: string, tag: string): string | undefined {
  const m = new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`).exec(xml);
  return m?.[1]?.trim() || undefined;
}

/** Author fields in Word, Excel and PowerPoint files (docProps/core.xml and app.xml). */
export async function officeProperties(path: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const core = await runFile(UNZIP, ["-p", path, "docProps/core.xml"], { timeoutMs: 15_000 }).catch(() => ({
    stdout: "",
  }));
  const app = await runFile(UNZIP, ["-p", path, "docProps/app.xml"], { timeoutMs: 15_000 }).catch(() => ({
    stdout: "",
  }));
  for (const [key, tag] of [
    ["creator", "dc:creator"],
    ["lastModifiedBy", "cp:lastModifiedBy"],
    ["title", "dc:title"],
  ] as const) {
    const v = tagValue(core.stdout, tag);
    if (v) out[key] = v;
  }
  for (const [key, tag] of [
    ["company", "Company"],
    ["manager", "Manager"],
    ["application", "Application"],
  ] as const) {
    const v = tagValue(app.stdout, tag);
    if (v) out[key] = v;
  }
  return out;
}

/** Download source from the "where from" attribute macOS adds to downloads. */
async function whereFrom(path: string): Promise<string[]> {
  const { stdout } = await runFile("/usr/bin/mdls", ["-raw", "-name", "kMDItemWhereFroms", path], {
    timeoutMs: 10_000,
  }).catch(() => ({ stdout: "" }));
  return [...stdout.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/** Reads what each file says about who made it, with what, where and when. */
export async function inspectPrivacy(path: string): Promise<PrivacyReport> {
  const findings: PrivacyFinding[] = [];
  const add = (f: PrivacyFinding) => findings.push(f);
  const ext = extensionOf(basename(path));

  if (IMAGE_EXTENSIONS.has(ext)) {
    const [m] = await imageMetadata([path]).catch(() => []);
    if (m && !m.error) {
      if (m.latitude !== undefined && m.longitude !== undefined)
        add({
          kind: "location",
          label: "Location",
          value: `${m.latitude.toFixed(5)}, ${m.longitude.toFixed(5)}`,
          severity: "high",
          removable: true,
        });
      const device = [m.make, m.model].filter(Boolean).join(" ");
      if (device) add({ kind: "device", label: "Camera", value: device, severity: "medium", removable: true });
      if (m.lens) add({ kind: "device", label: "Lens", value: m.lens, severity: "low", removable: true });
      if (m.software) add({ kind: "software", label: "Software", value: m.software, severity: "low", removable: true });
      if (m.taken) add({ kind: "dates", label: "Date taken", value: m.taken, severity: "low", removable: true });
    }
  } else if (ext === "pdf") {
    const [i] = await pdfInfo([path]).catch(() => []);
    if (i && !i.error && !i.locked) {
      if (i.author) add({ kind: "person", label: "Author", value: i.author, severity: "medium", removable: true });
      if (i.title) add({ kind: "notes", label: "Title", value: i.title, severity: "low", removable: true });
      if (i.creator)
        add({ kind: "software", label: "Created with", value: i.creator, severity: "low", removable: true });
      if (i.producer)
        add({ kind: "software", label: "Produced by", value: i.producer, severity: "low", removable: false });
      if (i.keywords?.length)
        add({ kind: "notes", label: "Keywords", value: i.keywords.join(", "), severity: "low", removable: true });
    }
  } else if (OFFICE.has(ext)) {
    const p = await officeProperties(path);
    if (p.creator) add({ kind: "person", label: "Author", value: p.creator, severity: "medium", removable: false });
    if (p.lastModifiedBy)
      add({ kind: "person", label: "Last edited by", value: p.lastModifiedBy, severity: "medium", removable: false });
    if (p.company) add({ kind: "person", label: "Company", value: p.company, severity: "medium", removable: false });
    if (p.manager) add({ kind: "person", label: "Manager", value: p.manager, severity: "medium", removable: false });
  } else if (isAudio(path) || isVideo(path)) {
    const info = await mediaInfo(path).catch(() => undefined);
    for (const [key, label] of [
      ["artist", "Artist"],
      ["author", "Author"],
      ["location", "Location"],
      ["make", "Device"],
      ["model", "Device model"],
      ["software", "Software"],
    ] as const) {
      const v = info?.metadata[key];
      if (v)
        add({
          kind:
            key === "location"
              ? "location"
              : key === "make" || key === "model"
                ? "device"
                : key === "software"
                  ? "software"
                  : "person",
          label,
          value: v,
          severity: key === "location" ? "high" : "low",
          removable: false,
        });
    }
  }

  const xattrs = await listXattrs(path);
  if (xattrs.some((x) => x.name === "com.apple.metadata:kMDItemWhereFroms")) {
    const urls = await whereFrom(path);
    add({
      kind: "origin",
      label: "Downloaded from",
      value: urls.join(", ") || "a download source",
      severity: "medium",
      removable: true,
    });
  }
  if (xattrs.some((x) => x.name === "com.apple.quarantine"))
    add({ kind: "origin", label: "Download marker", value: "macOS quarantine flag", severity: "low", removable: true });
  const comment = await readComment(path).catch(() => "");
  if (comment) add({ kind: "notes", label: "Finder comment", value: comment, severity: "medium", removable: true });
  const tags = (await readTags([path]).catch(() => ({}) as Record<string, string[]>))[path] ?? [];
  if (tags.length) add({ kind: "notes", label: "Tags", value: tags.join(", "), severity: "low", removable: true });

  const rank = { high: 0, medium: 1, low: 2 };
  findings.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { path, findings };
}
