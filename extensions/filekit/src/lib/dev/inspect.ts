import { lstat, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { extensionOf } from "../filesystem/names";
import { walk } from "../scan/walk";
import { loadIgnore } from "./ignore";

const LANGUAGES: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  mts: "TypeScript",
  cts: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  py: "Python",
  rb: "Ruby",
  go: "Go",
  rs: "Rust",
  java: "Java",
  kt: "Kotlin",
  swift: "Swift",
  c: "C",
  h: "C",
  cpp: "C++",
  cc: "C++",
  hpp: "C++",
  cs: "C#",
  php: "PHP",
  dart: "Dart",
  lua: "Lua",
  sh: "Shell",
  zsh: "Shell",
  bash: "Shell",
  sql: "SQL",
  html: "HTML",
  htm: "HTML",
  css: "CSS",
  scss: "SCSS",
  vue: "Vue",
  svelte: "Svelte",
  json: "JSON",
  yaml: "YAML",
  yml: "YAML",
  toml: "TOML",
  xml: "XML",
  md: "Markdown",
  mdx: "Markdown",
  ex: "Elixir",
  exs: "Elixir",
  scala: "Scala",
  r: "R",
  m: "Objective-C",
};

export function languageOf(name: string): string | undefined {
  return LANGUAGES[extensionOf(name)];
}

export interface LanguageStat {
  language: string;
  files: number;
  lines: number;
}

export interface Dependencies {
  source: string;
  runtime: string[];
  dev: string[];
}

export interface ProjectReport {
  root: string;
  name: string;
  files: number;
  sourceFiles: number;
  lines: number;
  languages: LanguageStat[];
  dependencies: Dependencies[];
  manifests: string[];
  hasGit: boolean;
  hasEnv: boolean;
  truncated: boolean;
}

function countLines(text: string): number {
  if (!text) return 0;
  const n = text.split("\n").length;
  return text.endsWith("\n") ? n - 1 : n;
}

/** Reads dependency names from the manifests it knows. Unknown or broken manifests are skipped. */
export async function readDependencies(root: string): Promise<Dependencies[]> {
  const out: Dependencies[] = [];
  const read = (name: string) => readFile(join(root, name), "utf8").catch(() => undefined);

  const pkg = await read("package.json");
  if (pkg) {
    try {
      const j = JSON.parse(pkg) as Record<string, Record<string, string> | undefined>;
      out.push({
        source: "package.json",
        runtime: Object.keys(j.dependencies ?? {}),
        dev: Object.keys(j.devDependencies ?? {}),
      });
    } catch {
      // malformed package.json: leave it out
    }
  }
  const py = await read("pyproject.toml");
  if (py) {
    const list = /\bdependencies\s*=\s*\[([\s\S]*?)\]/.exec(py)?.[1] ?? "";
    const runtime = [...list.matchAll(/["']([A-Za-z0-9_.-]+)/g)].map((m) => m[1]);
    const poetry = /\[tool\.poetry\.dependencies\]([\s\S]*?)(?:\n\[|$)/.exec(py)?.[1] ?? "";
    runtime.push(...[...poetry.matchAll(/^([A-Za-z0-9_.-]+)\s*=/gm)].map((m) => m[1]).filter((n) => n !== "python"));
    out.push({ source: "pyproject.toml", runtime: [...new Set(runtime)], dev: [] });
  }
  const req = await read("requirements.txt");
  if (req) {
    out.push({
      source: "requirements.txt",
      runtime: req
        .split("\n")
        .map((l) => /^([A-Za-z0-9_.-]+)/.exec(l.trim())?.[1])
        .filter((x): x is string => Boolean(x)),
      dev: [],
    });
  }
  const gomod = await read("go.mod");
  if (gomod) {
    const block = /require\s*\(([\s\S]*?)\)/.exec(gomod)?.[1] ?? "";
    const single = [...gomod.matchAll(/^require\s+([^\s(]+)/gm)].map((m) => m[1]);
    const mods = [...block.matchAll(/^\s*(\S+)\s+v/gm)].map((m) => m[1]);
    out.push({ source: "go.mod", runtime: [...new Set([...mods, ...single])], dev: [] });
  }
  const cargo = await read("Cargo.toml");
  if (cargo) {
    const section = (name: string) => {
      const body = new RegExp(`\\[${name}\\]([\\s\\S]*?)(?:\\n\\[|$)`).exec(cargo)?.[1] ?? "";
      return [...body.matchAll(/^([A-Za-z0-9_-]+)\s*=/gm)].map((m) => m[1]);
    };
    out.push({ source: "Cargo.toml", runtime: section("dependencies"), dev: section("dev-dependencies") });
  }
  return out;
}

/** Walks a project (respecting .gitignore) and counts files, lines and languages. */
export async function inspectProject(root: string, signal?: AbortSignal): Promise<ProjectReport> {
  const ignore = await loadIgnore(root);
  const langs = new Map<string, LanguageStat>();
  const pruned: string[] = [];
  let files = 0;
  let sourceFiles = 0;
  let lines = 0;
  let truncated = false;
  const stats = { count: 0, truncated: false, unreadable: [] as string[] };
  for await (const e of walk(root, { includeHidden: true, signal, maxEntries: 100_000 }, stats)) {
    if (pruned.some((p) => e.rel.startsWith(`${p}/`))) continue;
    if (ignore.ignores(e.rel, e.isDir)) {
      if (e.isDir) pruned.push(e.rel);
      continue;
    }
    if (e.isDir || e.isLink) continue;
    files += 1;
    const lang = languageOf(e.name);
    if (!lang || e.size > 2 * 1024 * 1024) continue;
    const text = await readFile(e.path, "utf8").catch(() => "");
    const n = countLines(text);
    sourceFiles += 1;
    lines += n;
    const s = langs.get(lang) ?? { language: lang, files: 0, lines: 0 };
    s.files += 1;
    s.lines += n;
    langs.set(lang, s);
  }
  truncated = stats.truncated;
  const exists = async (name: string) => (await readFile(join(root, name)).catch(() => undefined)) !== undefined;
  const manifestNames = [
    "package.json",
    "pyproject.toml",
    "requirements.txt",
    "go.mod",
    "Cargo.toml",
    "Gemfile",
    "pom.xml",
    "build.gradle",
    "Package.swift",
    "composer.json",
  ];
  const manifests: string[] = [];
  for (const m of manifestNames) if (await exists(m)) manifests.push(m);
  return {
    root,
    name: basename(root),
    files,
    sourceFiles,
    lines,
    languages: [...langs.values()].sort((a, b) => b.lines - a.lines),
    dependencies: await readDependencies(root),
    manifests,
    hasGit: await lstat(join(root, ".git")).then(
      () => true,
      () => false,
    ),
    hasEnv: await lstat(join(root, ".env")).then(
      () => true,
      () => false,
    ),
    truncated,
  };
}
