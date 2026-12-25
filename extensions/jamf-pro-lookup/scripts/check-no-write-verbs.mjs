#!/usr/bin/env node
/**
 * Read-only guard: fail if src/ could send anything other than a GET.
 *
 * Parses every source file with the TypeScript compiler, so formatting tricks
 * (quoted keys, strings containing "//", assignments split over lines) don't
 * slip past. Rules:
 * - Imports, require() and import() may only load relative files or the
 *   packages below, and from those packages only the listed names.
 * - `fetch` is called exactly once, inside safeFetch in src/lib/jamf.ts.
 * - No request path for FileVault keys, recovery lock or LAPS passwords.
 * - Every `method` property or assignment must be the literal "GET", except
 *   exactly one in src/lib/jamf.ts (the OAuth token POST), which must be
 *   preceded by a `jamf-guard-allow` comment.
 * - No other network APIs, no Raycast AI, exec, AppleScript or SQL helpers,
 *   no eval/Function/Reflect/globalThis/process, and no computed property
 *   names built from non-literal expressions.
 *
 * This is a tripwire against accidental write calls, not a defence against
 * someone deliberately working around it. The hard limit is the read-only
 * API role.
 *
 * Runs before dev, build, lint and publish (see package.json).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname, relative } from "node:path";
import ts from "typescript";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC_DIR = join(ROOT, "src");
const FETCH_HOME = join("src", "lib", "jamf.ts");
const ALLOW_MARKER = "jamf-guard-allow";
const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];
// Named imports allowed from each package. Extend deliberately.
const ALLOWED_IMPORTS = {
  "@raycast/api": [
    "Action",
    "ActionPanel",
    "Color",
    "Detail",
    "environment",
    "getPreferenceValues",
    "Icon",
    "List",
    "LocalStorage",
  ],
  "@raycast/utils": ["useCachedPromise"],
  react: ["useCallback", "useEffect", "useMemo", "useState"],
};
const FORBIDDEN_NAMES = new Set([
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "sendBeacon",
  "Request",
  "useFetch",
  "useStreamJSON",
  "useAI",
  "AI",
  "useExec",
  "runAppleScript",
  "runPowerShellScript",
  "executeSQL",
  "useSQL",
  "open",
  "eval",
  "Function",
  "Reflect",
  "globalThis",
  "global",
  "window",
  "self",
  "process",
  "defineProperty",
  "getBuiltinModule",
]);

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (EXTENSIONS.includes(extname(full))) out.push(full);
  }
  return out;
}

const violations = [];
let sanctionedPosts = 0;
let fetchCalls = 0;
// Path segments for secret data; mirrors SECRET_ENDPOINT_PATTERN in src/lib/jamf.ts.
// Only text containing "/" is checked, so UI labels like "FileVault" pass.
const SECRET_SEGMENT =
  /(^|\/)(filevault|recovery-?keys?|recovery-lock[\w-]*|local-admin-password|laps|[\w-]*device-lock-pin|password)(\/|\?|$)/i;

/** The value of a string literal, or of literals joined with +; else undefined. */
function literalText(node) {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = literalText(node.left);
    const right = literalText(node.right);
    if (left !== undefined && right !== undefined) return left + right;
  }
  return undefined;
}

function isSecretPath(text) {
  return text.includes("/") && SECRET_SEGMENT.test(text);
}

/** Name of the nearest enclosing function declaration, if any. */
function enclosingFunctionName(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isFunctionDeclaration(n)) return n.name?.text;
  }
  return undefined;
}

function propertyName(name) {
  if (!name) return undefined;
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) return name.text;
  if (ts.isComputedPropertyName(name) && ts.isStringLiteralLike(name.expression)) {
    return name.expression.text;
  }
  return undefined;
}

function isGetLiteral(node) {
  return node && ts.isStringLiteralLike(node) && node.text === "GET";
}

function checkFile(file) {
  const rel = relative(ROOT, file);
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const isFetchHome = rel === FETCH_HOME;

  const fail = (node, why) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    violations.push(`${rel}:${line + 1}  ${why}: ${node.getText(source).split("\n")[0].trim()}`);
  };

  const hasAllowMarker = (node) =>
    (ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []).some((r) =>
      text.slice(r.pos, r.end).includes(ALLOW_MARKER),
    );

  const checkModule = (node, specifier) => {
    if (!specifier || !ts.isStringLiteralLike(specifier)) {
      fail(node, "non-literal module specifier");
      return;
    }
    const name = specifier.text;
    if (name.startsWith(".")) return;
    const allowed = ALLOWED_IMPORTS[name];
    if (!allowed) {
      fail(node, `module not on the allowlist (${name})`);
      return;
    }
    // Packages may only be imported with named imports from their list.
    const clause = ts.isImportDeclaration(node) ? node.importClause : undefined;
    const named = clause?.namedBindings;
    if (!clause || clause.name || !named || !ts.isNamedImports(named)) {
      fail(node, `only named imports are allowed from ${name}`);
      return;
    }
    for (const el of named.elements) {
      const imported = (el.propertyName ?? el.name).text;
      if (!allowed.includes(imported)) fail(el, `${imported} isn't allowed from ${name}`);
    }
  };

  const checkMethod = (node, value) => {
    if (isGetLiteral(value)) return;
    if (isFetchHome && hasAllowMarker(node)) {
      sanctionedPosts++;
      return;
    }
    fail(node, "request method other than GET");
  };

  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) checkModule(node, node.moduleSpecifier);
    } else if (ts.isImportEqualsDeclaration(node)) {
      fail(node, "import = require");
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword)
        checkModule(node, node.arguments[0]);
      if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
        checkModule(node, node.arguments[0]);
      }
    } else if (
      ts.isComputedPropertyName(node) &&
      !ts.isStringLiteralLike(node.expression) &&
      !ts.isNumericLiteral(node.expression)
    ) {
      fail(node, "computed property name from a non-literal expression");
    } else if (
      ts.isElementAccessExpression(node) &&
      !ts.isStringLiteralLike(node.argumentExpression) &&
      !ts.isNumericLiteral(node.argumentExpression) &&
      ((ts.isBinaryExpression(node.parent) &&
        node.parent.left === node &&
        node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) ||
        (ts.isCallExpression(node.parent) && node.parent.expression === node))
    ) {
      // Reading obj[key] is fine; assigning or calling through one isn't.
      fail(node, "assignment or call through a computed key");
    } else if (ts.isPropertyAssignment(node) && propertyName(node.name) === "method") {
      checkMethod(node, node.initializer);
    } else if (ts.isShorthandPropertyAssignment(node) && node.name.text === "method") {
      checkMethod(node, undefined);
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ((ts.isPropertyAccessExpression(node.left) && node.left.name.text === "method") ||
        (ts.isElementAccessExpression(node.left) &&
          ts.isStringLiteralLike(node.left.argumentExpression) &&
          node.left.argumentExpression.text === "method"))
    ) {
      checkMethod(node, node.right);
    } else if (ts.isIdentifier(node)) {
      if (node.text === "fetch") {
        const isCall = ts.isCallExpression(node.parent) && node.parent.expression === node;
        if (!isFetchHome) fail(node, "fetch outside src/lib/jamf.ts");
        else if (!isCall || enclosingFunctionName(node) !== "safeFetch") {
          fail(node, "fetch used outside safeFetch");
        } else fetchCalls++;
      }
      if (FORBIDDEN_NAMES.has(node.text)) fail(node, `forbidden API (${node.text})`);
    } else if (ts.isStringLiteralLike(node) && node.text === "fetch" && !isFetchHome) {
      fail(node, "fetch referenced by string");
    } else if (
      (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) &&
      isSecretPath(node.text)
    ) {
      fail(node, "request path for secret data");
    } else if (
      (ts.isStringLiteralLike(node) || ts.isBinaryExpression(node)) &&
      !(ts.isBinaryExpression(node.parent) && literalText(node.parent) !== undefined) &&
      literalText(node) !== undefined &&
      isSecretPath(literalText(node))
    ) {
      fail(node, "request path for secret data");
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

for (const file of walk(SRC_DIR)) checkFile(file);
if (fetchCalls !== 1) {
  violations.push(
    `${FETCH_HOME}  expected exactly one fetch call (in safeFetch), found ${fetchCalls}`,
  );
}
if (sanctionedPosts !== 1) {
  violations.push(
    `${FETCH_HOME}  expected exactly one "${ALLOW_MARKER}" token POST, found ${sanctionedPosts}`,
  );
}

if (violations.length > 0) {
  for (const v of violations) console.error(`✗ ${v}`);
  console.error(
    `\nGuard FAILED: ${violations.length} violation(s). This extension is read-only: ` +
      `requests go through jamfGet, and only the token POST may carry "${ALLOW_MARKER}".`,
  );
  process.exit(1);
}
console.log("✓ Guard passed: one fetch, in safeFetch; no other request methods or network APIs.");
