import { homedir } from "node:os";
import { isAbsolute, join, normalize } from "node:path";
import { FileKitError } from "../errors";
import { validateFilter, type FileFilter } from "../filter/filter";
import { type FileKind, KIND_ORDER } from "../kinds";
import { newWorkflow, validateStep } from "../workflows/engine";
import type { Workflow, WorkflowStep } from "../workflows/types";

/**
 * What Ask FileKit turns a request into: a folder, which files in it, and an ordinary FileKit workflow.
 * Whoever writes it (built-in rules or an AI), it's validated here, shown as a preview and dry run,
 * and only runs when you say so. It can't delete anything or run commands.
 */
export interface IntelligentPlan {
  summary: string;
  folder: string;
  recursive: boolean;
  steps: WorkflowStep[];
  /** Things the plan can't do as a workflow but a FileKit view can, such as finding duplicates. */
  extras: ("find-duplicates" | "analyze")[];
}

/** Step types an AI may propose. "trash" is never allowed; "organize" needs a saved rule. */
const ALLOWED = new Set([
  "filter",
  "convert",
  "rename",
  "compress",
  "copy",
  "move",
  "review",
  "checksum",
  "formatData",
]);

function expandHome(p: string): string {
  return p === "~" ? homedir() : p.startsWith("~/") ? join(homedir(), p.slice(2)) : p;
}

/** Folders the plan may read from or write to: inside your home folder (or a given root), never system folders. */
export function safeFolder(path: string, roots: string[]): string | undefined {
  const abs = normalize(expandHome(path));
  if (!isAbsolute(abs) || abs.split("/").includes("..")) return undefined;
  const inRoot = roots.some((r) => abs === r || abs.startsWith(`${r}/`));
  if (!inRoot) return undefined;
  // System folders are refused unless a root explicitly includes them (tests use the temp folder).
  const system = /^\/(System|Library|bin|sbin|usr|private|etc|var|Applications)(\/|$)/.test(abs);
  return system && !roots.some((r) => r !== "/" && /^\/(private|var)\//.test(r) && abs.startsWith(`${r}/`))
    ? undefined
    : abs;
}

export interface PlanCheck {
  plan?: IntelligentPlan;
  problems: string[];
}

/** Validates a plan from any source. Unknown or unsafe parts are dropped and reported. */
export function validatePlan(raw: unknown, context: { folder: string; roots?: string[] }): PlanCheck {
  const problems: string[] = [];
  const roots = context.roots ?? [homedir(), "/Volumes"];
  if (!raw || typeof raw !== "object") return { problems: ["The plan is empty"] };
  const r = raw as Record<string, unknown>;
  const folder = safeFolder(typeof r.folder === "string" && r.folder.trim() ? r.folder : context.folder, roots);
  if (!folder)
    return { problems: [`FileKit only works inside your home folder and connected drives, not ${String(r.folder)}`] };
  const steps: WorkflowStep[] = [];
  for (const [i, s] of (Array.isArray(r.steps) ? r.steps : []).slice(0, 12).entries()) {
    const type = (s as { type?: unknown })?.type;
    if (typeof type !== "string" || !ALLOWED.has(type)) {
      problems.push(`Step ${i + 1} (${String(type)}) isn't allowed and was left out`);
      continue;
    }
    const step = validateStep(
      type === "copy" || type === "move"
        ? {
            ...(s as object),
            destination: (() => {
              const d = (s as { destination?: unknown }).destination;
              if (typeof d !== "string" || !d.trim()) return d;
              const abs = isAbsolute(expandHome(d)) ? expandHome(d) : join(folder, d);
              return safeFolder(abs, roots) ?? "";
            })(),
          }
        : s,
    );
    if (!step) problems.push(`Step ${i + 1} (${type}) wasn't valid and was left out`);
    else steps.push(step);
  }
  const extras = (Array.isArray(r.extras) ? r.extras : []).filter(
    (x): x is IntelligentPlan["extras"][number] => x === "find-duplicates" || x === "analyze",
  );
  if (steps.length === 0 && extras.length === 0) return { problems: [...problems, "Nothing in the plan can be done"] };
  return {
    plan: {
      summary: typeof r.summary === "string" ? r.summary.slice(0, 300) : "",
      folder,
      recursive: r.recursive === true,
      steps,
      extras,
    },
    problems,
  };
}

/** A runnable, storable workflow (its id passes the workflow store's validation). */
export function planToWorkflow(plan: IntelligentPlan, name = "Ask FileKit"): Workflow {
  return { ...newWorkflow(name.trim().slice(0, 60) || "Ask FileKit"), steps: plan.steps, removeIntermediates: false };
}

// MARK: Built-in rules (no AI)

const KIND_WORDS: [RegExp, FileKind][] = [
  [/\b(pdfs?)\b/, "PDFs"],
  [/\b(images?|photos?|pictures?|screenshots?|pics)\b/, "Images"],
  [/\b(videos?|movies?|clips?|recordings?)\b/, "Video"],
  [/\b(audio|music|songs?|podcasts?|sounds?)\b/, "Audio"],
  [/\b(archives|zip files|zips)\b/, "Archives"],
  [/\b(installers?|dmgs?|pkgs?)\b/, "Installers"],
  [/\b(spreadsheets?|excel)\b/, "Spreadsheets"],
  [/\b(presentations?|slides|decks?|keynotes?)\b/, "Presentations"],
  [/\b(documents?|docs|text files?)\b/, "Documents"],
  [/\b(code|source files?|scripts?)\b/, "Code"],
];

const FOLDERS: [RegExp, string][] = [
  [/\bdownloads?\b/, "~/Downloads"],
  [/\bdesktop\b/, "~/Desktop"],
  [/\bdocuments folder\b|\bmy documents\b/, "~/Documents"],
  [/\bpictures folder\b/, "~/Pictures"],
  [/\bmovies folder\b/, "~/Movies"],
  [/\bmusic folder\b/, "~/Music"],
];

const UNITS: Record<string, number> = { kb: 1e3, mb: 1e6, gb: 1e9, k: 1e3, m: 1e6, g: 1e9 };
const DAYS: Record<string, number> = { day: 1, week: 7, month: 30, year: 365 };

function filterFrom(clause: string): FileFilter {
  const f: FileFilter = {};
  const kinds = KIND_WORDS.filter(([re]) => re.test(clause)).map(([, k]) => k);
  if (kinds.length) f.kinds = [...new Set(kinds)];
  if (/\bscreenshots?\b/.test(clause)) f.nameContains = "screenshot";
  const ext = /\.([a-z0-9]{1,8})\b|\b(jpe?g|png|heic|gif|docx?|xlsx?|csv|txt|md|mp4|mov|mp3|zip)\s+files?\b/.exec(
    clause,
  );
  if (ext && !kinds.length) f.extensions = [(ext[1] ?? ext[2]).replace("jpeg", "jpg")];
  const named =
    /\b(?:named|called|containing|with)\s+["“]?([\w .-]{2,40}?)["”]?(?=\s+(?:to|into|in|older|larger|bigger|smaller)\b|$|,)/.exec(
      clause,
    );
  if (named) f.nameContains = named[1].trim();
  const noun = /\b(invoices?|receipts?|statements?|contracts?|resumes?|cvs?|tickets?|boarding passes?)\b/.exec(clause);
  if (noun && !f.nameContains) f.nameContains = noun[1].replace(/s$/, "").replace(/^cv$/, "cv");
  const size = /\b(?:larger|bigger|over|more) than\s+(\d+(?:\.\d+)?)\s*(kb|mb|gb|k|m|g)\b/.exec(clause);
  if (size) f.minBytes = Math.round(Number(size[1]) * UNITS[size[2]]);
  const small = /\b(?:smaller|under|less) than\s+(\d+(?:\.\d+)?)\s*(kb|mb|gb|k|m|g)\b/.exec(clause);
  if (small) f.maxBytes = Math.round(Number(small[1]) * UNITS[small[2]]);
  const old =
    /\bolder than\s+(\d+)\s*(day|week|month|year)s?\b|\bnot (?:opened|used|touched|modified) (?:in|for)\s+(\d+)\s*(day|week|month|year)s?\b/.exec(
      clause,
    );
  if (old) f.olderThanDays = Number(old[1] ?? old[3]) * DAYS[old[2] ?? old[4]];
  const recent = /\b(?:from|in) the last\s+(\d+)\s*(day|week|month|year)s?\b|\bthis (week|month)\b|\btoday\b/.exec(
    clause,
  );
  if (recent) f.newerThanDays = recent[1] ? Number(recent[1]) * DAYS[recent[2]] : recent[3] ? DAYS[recent[3]] : 1;
  return f;
}

function destinationFrom(clause: string): string | undefined {
  const m = /\b(?:to|into|in)\s+(?:the\s+|my\s+|a\s+)?["“]?(~?\/?[\w ./-]+?)["”]?(?:\s+folder)?\s*$/.exec(clause);
  if (!m) return undefined;
  const d = m[1].trim();
  const known = FOLDERS.find(([re]) => re.test(`${d.toLowerCase()} folder`));
  if (known) return known[1];
  if (/^documents$/i.test(d)) return "~/Documents";
  return d;
}

function step(base: Partial<WorkflowStep> & { type: WorkflowStep["type"] }, when: FileFilter): Record<string, unknown> {
  return Object.keys(when).length ? { ...base, when: validateFilter(when).ok ? when : undefined } : base;
}

/**
 * Turns plain requests into a plan without AI, for things like:
 * "move pdfs older than 30 days to Archive", "convert screenshots to png", "zip videos larger than 1 GB",
 * "rename photos with the date taken", "show me duplicates in Downloads".
 */
export function planFromRules(request: string, context: { folder: string }): IntelligentPlan {
  const original = request.replace(/[.!?]+$/, "");
  const text = original.toLowerCase();
  const folderHit = FOLDERS.find(([re]) => re.test(text));
  const folder = expandHome(folderHit?.[1] ?? context.folder);
  // Split the original (to keep the case of folder names) and match on a lower-case copy.
  const pieces = original
    .split(
      /,|;|\band then\b|\bthen\b|\band also\b|\band (?=(?:move|copy|put|convert|resize|zip|compress|rename|show|find|review|clean|optimi[sz]e|checksum)\b)/i,
    )
    .map((c) => c.trim())
    .filter(Boolean);
  const steps: Record<string, unknown>[] = [];
  const extras: IntelligentPlan["extras"] = [];
  const done: string[] = [];
  for (const piece of pieces) {
    const clause = piece.toLowerCase();
    // The destination ("to Archive") isn't part of which files are meant.
    const subject = clause.replace(/\b(?:to|into)\s+.+$/, "");
    const when = filterFrom(subject);
    if (/\b(duplicates?|same files?)\b/.test(clause)) {
      extras.push("find-duplicates");
      done.push("find duplicates");
      continue;
    }
    if (/\b(what'?s taking|analy[sz]e|biggest|space)\b/.test(clause)) {
      extras.push("analyze");
      done.push("analyze the folder");
      continue;
    }
    const dest = destinationFrom(piece.replace(/\b(?:in|on) (?:my |the )?(?:downloads?|desktop)\b(?:\s+folder)?/i, ""));
    if (/\b(move|put|file|sort)\b/.test(clause) && dest) {
      steps.push(step({ type: "move", destination: dest }, when));
      done.push(`move to ${dest}`);
    } else if (/\bcopy\b/.test(clause) && dest) {
      steps.push(step({ type: "copy", destination: dest }, when));
      done.push(`copy to ${dest}`);
    } else if (
      /\b(convert|turn|save)\b.*\b(to|as|into)\s+(png|jpe?g|webp|heic|mp4|mp3|m4a|gif|markdown|md|html|docx|json|yaml|csv)\b/.test(
        clause,
      )
    ) {
      const fmt =
        /\b(?:to|as|into)\s+(png|jpe?g|webp|heic|mp4|mp3|m4a|gif|markdown|md|html|docx|json|yaml|csv)\b/.exec(
          clause,
        )?.[1] ?? "";
      const id: Record<string, string> = {
        png: "image:png",
        jpg: "image:jpg",
        jpeg: "image:jpg",
        webp: "image:webp",
        heic: "image:heic",
        mp4: "video:mp4",
        gif: "video:gif",
        mp3: "audio:mp3",
        m4a: "audio:m4a",
        markdown: "doc:md",
        md: "doc:md",
        html: "doc:html",
        docx: "doc:docx",
        json: "data:json",
        yaml: "data:yaml",
        csv: "data:csv",
      };
      steps.push(step({ type: "convert", conversionId: id[fmt] } as never, when));
      done.push(`convert to ${fmt}`);
    } else if (/\bresize\b/.test(clause)) {
      const px = Number(/(\d{2,5})\s*(?:px|pixels?)\b/.exec(clause)?.[1] ?? 1600);
      steps.push(
        step({ type: "convert", conversionId: "image:resize", maxDimension: px } as never, {
          kinds: ["Images"],
          ...when,
        }),
      );
      done.push(`resize to ${px}px`);
    } else if (
      /\b(optimi[sz]e|shrink|compress)\b.*\b(images?|photos?|screenshots?|pictures?)\b|\b(images?|photos?|screenshots?)\b.*\b(optimi[sz]e|shrink|compress)\b/.test(
        clause,
      )
    ) {
      steps.push(step({ type: "convert", conversionId: "image:optimize" } as never, { kinds: ["Images"], ...when }));
      done.push("optimize images");
    } else if (/\b(zip|compress|archive)\b/.test(clause)) {
      steps.push(step({ type: "compress" }, when));
      done.push("zip");
    } else if (/\brename\b/.test(clause)) {
      const template = /\bdate taken\b/.test(clause)
        ? "{taken} {name}"
        : /\bdate\b/.test(clause)
          ? "{date} {name}"
          : /\bnumber|sequence\b/.test(clause)
            ? "{name} {n}"
            : "{name}";
      const caseMode = /\blower ?case\b/.test(clause)
        ? "lower"
        : /\bkebab\b|\bdashes\b/.test(clause)
          ? "kebab"
          : "keep";
      steps.push(
        step(
          {
            type: "rename",
            rules: {
              find: "",
              replace: "",
              useRegex: false,
              caseSensitive: false,
              template,
              start: 1,
              step: 1,
              pad: 2,
              caseMode,
              prefix: "",
              suffix: "",
              extensionMode: "keep",
              newExtension: "",
            },
          } as never,
          when,
        ),
      );
      done.push("rename");
    } else if (/\b(clean ?up|review|get rid|remove|delete)\b/.test(clause)) {
      steps.push(step({ type: "review" }, when));
      done.push("move to the Review folder");
    } else if (/\bchecksums?|sha256\b/.test(clause)) {
      steps.push(step({ type: "checksum" }, when));
      done.push("write checksums");
    } else if (/\bformat\b.*\b(json|yaml|xml)\b/.test(clause)) {
      steps.push(step({ type: "formatData" }, when));
      done.push("format data files");
    }
  }
  const recursive = /\b(and subfolders|recursively|everywhere|all folders)\b/.test(text);
  const check = validatePlan(
    { folder, recursive, steps, extras, summary: done.length ? `I'll ${done.join(", then ")}.` : "" },
    { folder },
  );
  if (!check.plan)
    throw new FileKitError(
      "not-supported",
      "I couldn't turn that into steps",
      "Try “move PDFs older than 30 days to Archive” or “convert screenshots to png”. Or choose an AI in FileKit's preferences.",
    );
  return check.plan;
}

// MARK: Prompt for AI providers

export const PLAN_SYSTEM = `You turn a request about files on a Mac into a JSON plan for FileKit. Reply with one JSON object only:
{"summary": "one sentence", "folder": "/absolute/or/~/path", "recursive": false,
 "steps": [ ...workflow steps... ], "extras": []}

Each step may have "when": a filter that limits it to matching files; files that don't match pass through unchanged.
Filter fields (all optional): "kinds": [${KIND_ORDER.map((k) => `"${k}"`).join(", ")}], "extensions": ["pdf"], "nameContains": "invoice", "namePattern": "regex", "minBytes": 5000000, "maxBytes": 0, "olderThanDays": 30, "newerThanDays": 7.

Step types (only these):
{"type":"move","destination":"~/Documents/Invoices"}   moves files (folders are created)
{"type":"copy","destination":"~/Backup"}
{"type":"convert","conversionId":"image:jpg"}  ids: image:jpg image:png image:heic image:webp image:resize (with "maxDimension":1600) image:optimize image:strip-metadata video:mp4 video:hevc video:720p video:gif audio:m4a audio:mp3 doc:md doc:html doc:docx data:json data:yaml data:csv
{"type":"rename","rules":{"find":"","replace":"","useRegex":false,"caseSensitive":false,"template":"{taken} {name}","start":1,"step":1,"pad":2,"caseMode":"keep","prefix":"","suffix":"","extensionMode":"keep","newExtension":""}}  template tokens: {name} {n} {date} {parent} {ext} {taken} {camera} {artist} {album} {title}
{"type":"compress"}          zips the files
{"type":"review"}            moves files to a Review folder instead of deleting (never delete)
{"type":"checksum"}
"extras" may contain "find-duplicates" or "analyze" when the user asks to find duplicates or see what takes space.

Rules: never delete; use "review" for cleanup. Use paths inside the user's home folder. Keep plans short. If you can't help, reply {"summary":"…","steps":[],"extras":[]}.`;

export function planPrompt(request: string, context: { folder: string; sample: string[] }): string {
  return `Current folder: ${context.folder}
Some files there: ${context.sample.slice(0, 40).join(", ") || "(none listed)"}
Today: ${new Date().toISOString().slice(0, 10)}
Request: ${request}`;
}
