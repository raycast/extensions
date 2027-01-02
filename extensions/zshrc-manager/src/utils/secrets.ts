/**
 * Secret detection and masking for displayed values.
 *
 * Masking is a display concern only: copy actions always receive the real
 * value. The heuristic keys on the variable NAME, never the value — matching
 * on value shape produces false positives on ordinary paths.
 */

import { advanceSecretFrame, scanShellValueTokenEnd, type SecretScanFrame } from "./secret-scanner";
import { stripSurroundingQuotes } from "./shell-escape";

/**
 * Variable names matching this pattern are treated as secrets
 */
export const SECRET_NAME_PATTERN = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|PRIVATE|API)/i;

/**
 * Returns true when a variable name looks like it holds a secret
 */
export function isSecretName(name: string): boolean {
  return SECRET_NAME_PATTERN.test(name);
}

/**
 * Masks a value to its first and last three characters.
 *
 * Values of eight characters or fewer are masked entirely, since showing
 * six of eight characters would defeat the mask.
 */
export function maskValue(value: string): string {
  if (value.length <= 8) {
    return "••••••••";
  }
  return `${value.slice(0, 3)}•••••${value.slice(-3)}`;
}

/**
 * Value safe to feed into substring search filters: empty for secrets, so a
 * masked value can never be discovered by typing it
 */
export function searchableValue(name: string, value: string): string {
  return isSecretName(name) ? "" : value;
}

// The export/typeset prefix is optional so bare assignments of
// secret-looking names (`MY_TOKEN=…` before a later `export MY_TOKEN`)
// are masked in previews too
const EXPORT_LINE = /^(\s*(?:(?:export|typeset\s+-x)\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\+?=\s*)(.*)$/;

/**
 * Single-pass iterative scanner that both detects and masks secret-named
 * `VAR=value` / `VAR+=value` assignments at top level AND inside command
 * substitutions of non-secret assignments (`RESULT=$( API_TOKEN=... env)`),
 * while keeping non-secret assignments, literals, and trailing `# comments`
 * intact.
 */
function scanAndMaskLine(line: string): { hasSecret: boolean; masked: string } {
  const stack: SecretScanFrame[] = [];
  let hasSecret = false;
  let out = "";
  let i = 0;
  let topAtWordStart = true;

  while (i < line.length) {
    const top = stack[stack.length - 1];
    const inCommandPosition = top === undefined || top.kind === "cmdsub";
    const atWordStart = top === undefined ? topAtWordStart : top.kind === "cmdsub" ? top.atWordStart : false;
    const ch = line[i]!;

    if (inCommandPosition && atWordStart) {
      if (ch === "#") {
        out += line.slice(i);
        break;
      }
      if (/[A-Za-z_]/.test(ch)) {
        const identMatch = /^([A-Za-z_][A-Za-z0-9_]*)(\+?=)/.exec(line.slice(i));
        if (identMatch) {
          const varName = identMatch[1]!;
          const op = identMatch[2]!;
          const valStart = i + identMatch[0].length;
          if (isSecretName(varName)) {
            const valEnd = scanShellValueTokenEnd(line, valStart, top?.kind === "cmdsub");
            const rawToken = line.slice(valStart, valEnd);
            hasSecret = true;
            out += `${varName}${op}${maskValue(stripSurroundingQuotes(rawToken))}`;
            i = valEnd;
            if (top && top.kind === "cmdsub") {
              top.atWordStart = false;
              top.atCmdStart = false;
            } else {
              topAtWordStart = false;
            }
            continue;
          }
          // Non-secret assignment: emit `VAR=` and continue scanning its RHS
          // so nested `$( API_TOKEN=... )` commands are still inspected and masked.
          out += identMatch[0];
          i = valStart;
          if (top && top.kind === "cmdsub") {
            top.atWordStart = false;
            top.atCmdStart = false;
          } else {
            topAtWordStart = false;
          }
          if (line[i] === "(") {
            stack.push({ kind: "array", parenDepth: 1 });
            out += "(";
            i += 1;
          }
          continue;
        }
      }
    }

    if (stack.length > 0) {
      const next = advanceSecretFrame(line, i, stack);
      out += line.slice(i, next);
      i = next;
      if (stack.length === 0) {
        topAtWordStart = false;
      }
      continue;
    }

    // Top-level non-assignment characters
    if (ch === "\\" && i + 1 < line.length) {
      out += line.slice(i, i + 2);
      i += 2;
      topAtWordStart = false;
      continue;
    }
    if (ch === "'") {
      stack.push({ kind: "squote" });
      out += ch;
      i += 1;
      topAtWordStart = false;
      continue;
    }
    if (ch === '"') {
      stack.push({ kind: "dquote" });
      out += ch;
      i += 1;
      topAtWordStart = false;
      continue;
    }
    if (ch === "$" && line[i + 1] === "'") {
      stack.push({ kind: "ansic" });
      out += "$'";
      i += 2;
      topAtWordStart = false;
      continue;
    }
    if ((ch === "$" || ch === "<" || ch === ">") && line[i + 1] === "(") {
      stack.push({ kind: "cmdsub", parenDepth: 1, caseStack: [], atWordStart: true, atCmdStart: true });
      out += `${ch}(`;
      i += 2;
      topAtWordStart = false;
      continue;
    }
    if (ch === "$" && line[i + 1] === "{") {
      stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: false });
      out += "${";
      i += 2;
      topAtWordStart = false;
      continue;
    }
    if (ch === "`") {
      stack.push({ kind: "backtick" });
      out += ch;
      i += 1;
      topAtWordStart = false;
      continue;
    }
    out += ch;
    topAtWordStart = /[ \t;&|]/.test(ch);
    i += 1;
  }

  return { hasSecret, masked: out };
}

/**
 * Returns true if any `VAR=value` or `VAR+=value` assignment on `line`
 * (including compound lines and command substitutions like `RESULT=$( API_TOKEN=... env)`)
 * assigns to a secret-named variable.
 */
export function hasSecretAssignment(line: string): boolean {
  return scanAndMaskLine(line).hasSecret;
}

/**
 * Masks every secret-named `VAR=value` / `VAR+=value` assignment on a single
 * shell line while keeping non-secret assignments and trailing `# comments`
 * separate so neither compound lines (`export DEBUG=0 API_TOKEN=...`), nested
 * command substitutions (`RESULT=$( API_TOKEN=... env)`), array assignments
 * (`export API_KEYS=(a b c)`), nor short secrets followed by comments
 * (`export API_KEY=short # note`) ever leak plaintext characters.
 */
export function maskAllSecretsInLine(line: string): string {
  return scanAndMaskLine(line).masked;
}

/**
 * Masks secret export values inside raw zshrc content so previews and
 * markdown blocks can render file excerpts without displaying secrets
 */
export function maskSecretsInContent(content: string): string {
  return content
    .split("\n")
    .map((line) => {
      const scanned = scanAndMaskLine(line);
      if (scanned.hasSecret) {
        return scanned.masked;
      }
      const match = EXPORT_LINE.exec(line);
      if (match && isSecretName(match[2]!)) {
        return `${match[1]}${maskValue(stripSurroundingQuotes(match[3]!))}`;
      }
      return line;
    })
    .join("\n");
}
