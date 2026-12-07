import {
  applyChanges,
  Change,
  ConfigDocument,
  newConfigText,
  parseConfigText,
  readConfigFile,
  writeConfigFile,
  WriteOptions,
  WriteResult,
} from "./config-file";
import type { RootSchema } from "./schema";
import type { SchemaKind } from "./schema-store";
import { ValidationIssue, validateConfig } from "./validate";

/**
 * Plans and commits edits to a config file. A change is only written when it doesn't introduce
 * new schema problems, so the UI can never save a config OpenCode would reject. Problems that
 * were already in the file don't block unrelated edits.
 */

export interface ChangePlan {
  text: string;
  data: Record<string, unknown>;
  /** Problems the change would introduce. Empty when the change is safe to write. */
  newIssues: ValidationIssue[];
}

function issueKey(issue: ValidationIssue): string {
  return `${issue.label}|${issue.message}`;
}

export function planChanges(doc: ConfigDocument, schema: RootSchema, changes: Change[], kind: SchemaKind): ChangePlan {
  if (doc.errors.length > 0) {
    throw new Error(`${doc.path} has syntax errors (${doc.errors[0].message}). Fix them in an editor first.`);
  }
  const base = doc.exists ? doc.text : newConfigText(kind);
  const text = applyChanges(base, changes);
  const { data, errors } = parseConfigText(text);
  if (errors.length > 0) throw new Error(`The edit produced invalid JSONC (${errors[0].message}).`);
  const before = new Set(validateConfig(schema, doc.data).issues.map(issueKey));
  const newIssues = validateConfig(schema, data).issues.filter((issue) => !before.has(issueKey(issue)));
  return { text, data, newIssues };
}

export class ValidationError extends Error {
  constructor(public readonly issues: ValidationIssue[]) {
    super(issues.map((i) => `${i.label}: ${i.message}`).join("\n"));
    this.name = "ValidationError";
  }
}

/** Re-read the file, apply the changes, validate and write. */
export async function commitChanges(
  filePath: string,
  schema: RootSchema,
  kind: SchemaKind,
  changes: Change[],
  options: WriteOptions,
): Promise<WriteResult> {
  const doc = await readConfigFile(filePath);
  const plan = planChanges(doc, schema, changes, kind);
  if (plan.newIssues.length > 0) throw new ValidationError(plan.newIssues);
  return writeConfigFile(filePath, plan.text, options);
}
