import { applyChanges, Change, getAt, JsonObject, newConfigText, readConfigFile } from "./config-file";
import { DiffSummary, unifiedDiff } from "./diff";
import { fileVersion, planChanges } from "./edit";
import { diffToChanges } from "./migrations";
import type { RootSchema } from "./schema";
import type { SchemaKind } from "./schema-store";
import { findSecrets, maskSecret } from "./secrets";
import type { ValidationIssue } from "./validate";

export interface ChangePreview {
  changes: Change[];
  /** Diff of the file text, with secret values masked. */
  diff: DiffSummary;
  /** Schema problems the result would have. Non-empty means it must not be applied. */
  newIssues: ValidationIssue[];
  before: JsonObject;
  after: JsonObject;
  /** The file doesn't exist yet and would be created. */
  creates: boolean;
  /** The file version the changes were computed from; pass it to `commit` as `expected`. */
  version: string | null;
}

/** Hide secret values (from before and after) in diff text. */
export function maskSecretsIn(text: string, ...configs: JsonObject[]): string {
  const secrets = configs
    .flatMap((data) => findSecrets(data).map((s) => getAt(data, s.path)))
    .filter((v): v is string => typeof v === "string" && v.length >= 4)
    .sort((a, b) => b.length - a.length);
  let out = text;
  for (const secret of secrets) out = out.split(secret).join(maskSecret(secret));
  return out;
}

/** Preview turning a file's config into `transform(config)`, with the minimal set of edits. */
export async function previewTransform(
  filePath: string,
  schema: RootSchema,
  kind: SchemaKind,
  transform: (data: JsonObject) => JsonObject,
): Promise<ChangePreview> {
  const doc = await readConfigFile(filePath);
  if (doc.errors.length > 0) throw new Error("The file has syntax errors. Fix them in an editor first.");
  const after = transform(doc.data);
  const changes = diffToChanges(doc.data, after);
  const base = doc.exists ? doc.text : newConfigText(kind);
  const newText = changes.length > 0 ? applyChanges(base, changes) : base;
  const { newIssues } = planChanges(doc, schema, changes, kind);
  const diff = unifiedDiff(doc.exists ? doc.text : "", newText);
  return {
    changes,
    diff: { ...diff, text: maskSecretsIn(diff.text, doc.data, after) },
    newIssues,
    before: doc.data,
    after,
    creates: !doc.exists && changes.length > 0,
    version: fileVersion(doc),
  };
}
