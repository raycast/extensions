import { readFile, stat } from "node:fs/promises";
import { basename, relative } from "node:path";
import { looksBinary } from "../actions/paths";
import { scanText } from "../security/secrets";
import { languageOf } from "./inspect";
import { filesToSearch } from "./search";

export type ContextFormat = "md" | "txt" | "json" | "xml";

export interface ContextOptions {
  includeTests?: boolean;
  includeDocs?: boolean;
  /** Largest file to include, in KB. */
  maxFileKB?: number;
  /** Stop adding files past this many characters (roughly 4 characters per token). */
  maxChars?: number;
  /** Put a file tree at the top. */
  tree?: boolean;
  signal?: AbortSignal;
}

export interface ContextResult {
  text: string;
  files: string[];
  excluded: { path: string; reason: string }[];
  chars: number;
  tokens: number;
}

const LOCKFILES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "Cargo.lock",
  "poetry.lock",
  "Pipfile.lock",
  "Gemfile.lock",
  "composer.lock",
  "go.sum",
  "Package.resolved",
]);
const SECRET_NAMES =
  /^(\.env(\..*)?|.*\.(pem|key|p12|pfx|keystore|jks|der|crt|cer)|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|\.npmrc|\.pypirc|\.netrc|credentials(\.json)?|secrets?\.(json|ya?ml|toml))$/i;
const TEST_PATH = /(^|\/)(tests?|__tests__|spec|specs|e2e|fixtures|__mocks__)\/|\.(test|spec)\.[a-z]+$/i;
const DOC_PATH = /(^|\/)docs?\/|\.(md|mdx|rst|adoc|txt)$/i;
const MEDIA =
  /\.(png|jpe?g|gif|webp|ico|icns|svg|pdf|zip|gz|tgz|mp[34]|mov|wav|woff2?|ttf|otf|eot|dmg|exe|dll|so|dylib|a|o|class|jar|wasm|map|min\.js|min\.css)$/i;

/** Rough token count for planning context windows: about 4 characters per token for code and English. */
export const estimateTokens = (chars: number) => Math.ceil(chars / 4);

function treeOf(rels: string[]): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const rel of [...rels].sort()) {
    const parts = rel.split("/");
    for (let i = 0; i < parts.length; i += 1) {
      const key = parts.slice(0, i + 1).join("/");
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(`${"  ".repeat(i)}${parts[i]}${i < parts.length - 1 ? "/" : ""}`);
    }
  }
  return lines.join("\n");
}

const xmlEscape = (s: string) => s.replace(/]]>/g, "]]]]><![CDATA[>");

/**
 * Collects a project's source into one text for an AI assistant. It follows .gitignore, skips
 * dependencies, build output, lockfiles, binaries and media, leaves out files that look like
 * secrets (.env, keys) or contain one, and stops at a size budget.
 * The secret check is a safety net, not a guarantee: review before sharing.
 */
export async function buildProjectContext(
  root: string,
  format: ContextFormat,
  options: ContextOptions = {},
): Promise<ContextResult> {
  const maxBytes = (options.maxFileKB ?? 256) * 1024;
  const maxChars = options.maxChars ?? 2_000_000;
  const candidates = (await filesToSearch([root], { signal: options.signal })).sort();
  const included: { rel: string; text: string }[] = [];
  const excluded: ContextResult["excluded"] = [];
  let chars = 0;
  for (const path of candidates) {
    const rel = relative(root, path);
    const name = basename(path);
    const skip = (reason: string) => excluded.push({ path: rel, reason });
    if (SECRET_NAMES.test(name)) {
      skip("may contain secrets");
      continue;
    }
    if (LOCKFILES.has(name)) continue;
    if (MEDIA.test(name)) continue;
    if (!options.includeTests && TEST_PATH.test(rel)) continue;
    if (!options.includeDocs && DOC_PATH.test(rel) && !/^readme/i.test(name)) continue;
    const info = await stat(path).catch(() => undefined);
    if (!info || info.size === 0) continue;
    if (info.size > maxBytes) {
      skip(`larger than ${options.maxFileKB ?? 256} KB`);
      continue;
    }
    const buf = await readFile(path).catch(() => undefined);
    if (!buf || looksBinary(buf.subarray(0, 8192))) continue;
    const text = buf.toString("utf8");
    if (scanText(text).some((f) => f.severity === "high")) {
      skip("contains what looks like a secret");
      continue;
    }
    if (chars + text.length > maxChars) {
      skip("over the size budget");
      continue;
    }
    chars += text.length;
    included.push({ rel, text });
  }
  const name = basename(root);
  const tree = options.tree !== false ? treeOf(included.map((f) => f.rel)) : "";
  let out: string;
  switch (format) {
    case "md":
      out = [
        `# ${name}`,
        tree ? `## Files\n\n\`\`\`\n${tree}\n\`\`\`` : "",
        ...included.map((f) => {
          const fence = f.text.includes("```") ? "````" : "```";
          const lang = (languageOf(f.rel) ?? "").toLowerCase().replace(/[^a-z]/g, "");
          return `## ${f.rel}\n\n${fence}${lang}\n${f.text.replace(/\n$/, "")}\n${fence}`;
        }),
      ]
        .filter(Boolean)
        .join("\n\n");
      break;
    case "txt":
      out = [
        tree ? `${name}\n${tree}` : "",
        ...included.map((f) => `===== ${f.rel} =====\n${f.text.replace(/\n$/, "")}`),
      ]
        .filter(Boolean)
        .join("\n\n");
      break;
    case "json":
      out = JSON.stringify(
        { project: name, tree: tree || undefined, files: included.map((f) => ({ path: f.rel, content: f.text })) },
        null,
        2,
      );
      break;
    case "xml":
      out = [
        `<project name="${name.replace(/[<&"]/g, "")}">`,
        tree ? `<tree><![CDATA[\n${xmlEscape(tree)}\n]]></tree>` : "",
        ...included.map(
          (f) => `<file path="${f.rel.replace(/[<&"]/g, "")}"><![CDATA[\n${xmlEscape(f.text)}\n]]></file>`,
        ),
        "</project>",
      ]
        .filter(Boolean)
        .join("\n");
      break;
  }
  return {
    text: `${out}\n`,
    files: included.map((f) => f.rel),
    excluded,
    chars: out.length,
    tokens: estimateTokens(out.length),
  };
}
