import { ExecutionResult } from "../types";
import { findAndReplaceWithStats } from "./findReplace";

export type MultiFindReplaceMode = "literal" | "literalInsensitive" | "regex" | "regexInsensitive";

export interface FindReplaceRule {
  ruleNumber: number;
  find: string;
  replace: string;
}

function validateRegex(find: string, mode: MultiFindReplaceMode, ruleNumber: number): void {
  if (mode !== "regex" && mode !== "regexInsensitive") {
    return;
  }
  const flags = mode === "regexInsensitive" ? "gi" : "g";
  try {
    new RegExp(find, flags);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Rule ${ruleNumber}: invalid regex "${find}" (${reason}).`);
  }
}

export function parseFindReplaceRules(
  rulesText: string,
  separator = "=>",
  mode: MultiFindReplaceMode = "literal",
): FindReplaceRule[] {
  if (!separator) {
    throw new Error("Rule separator cannot be empty.");
  }

  const rawLines = rulesText.split(/\r?\n/);
  const parsed: FindReplaceRule[] = [];
  let ruleNumber = 0;

  for (const rawLine of rawLines) {
    if (rawLine.trim() === "") {
      continue;
    }
    ruleNumber += 1;

    const sepIndex = rawLine.indexOf(separator);
    if (sepIndex === -1) {
      throw new Error(`Rule ${ruleNumber}: missing separator "${separator}".`);
    }

    const find = rawLine.slice(0, sepIndex).trim();
    const replace = rawLine.slice(sepIndex + separator.length).trim();

    if (find === "") {
      throw new Error(`Rule ${ruleNumber}: find pattern cannot be empty.`);
    }

    validateRegex(find, mode, ruleNumber);
    parsed.push({ ruleNumber, find, replace });
  }

  if (parsed.length === 0) {
    throw new Error("At least one find & replace rule is required.");
  }

  return parsed;
}

export function multiFindReplace(
  input: string,
  rulesText: string,
  separator = "=>",
  mode: MultiFindReplaceMode = "literal",
): ExecutionResult {
  const rules = parseFindReplaceRules(rulesText, separator, mode);
  let current = input;
  let totalMatches = 0;
  const reportLines: string[] = [];

  for (const rule of rules) {
    const step = findAndReplaceWithStats(current, rule.find, rule.replace, mode);
    current = step.output;
    totalMatches += step.matchCount;
    const status = step.changedCount === 0 ? " (no-op)" : "";
    reportLines.push(
      `Rule ${rule.ruleNumber} ("${rule.find}" ${separator} "${rule.replace}"): ${step.matchCount} match${step.matchCount === 1 ? "" : "es"}, ${step.changedCount} changed${status}`,
    );
  }

  return {
    output: current,
    message: `Applied ${rules.length} rule${rules.length === 1 ? "" : "s"} (${totalMatches} replacement${totalMatches === 1 ? "" : "s"})`,
    report: reportLines.join("\n"),
  };
}
