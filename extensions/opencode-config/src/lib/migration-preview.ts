import { applyChanges, Change, getAt, readConfigFile } from "./config-file";
import { DiffSummary, unifiedDiff } from "./diff";
import { fileVersion, planChanges } from "./edit";
import { diffToChanges, MigrationGroup, MigrationNote, migrateConfig } from "./migrations";
import type { RootSchema } from "./schema";
import type { SchemaKind } from "./schema-store";
import { findSecrets, maskSecret } from "./secrets";
import type { ValidationIssue } from "./validate";

export interface MigrationPreview {
  changes: Change[];
  groups: MigrationGroup[];
  notes: MigrationNote[];
  /** Diff of the file text, with secret values masked. */
  diff: DiffSummary;
  /** Schema problems the migrated file would have. Non-empty means it must not be applied. */
  newIssues: ValidationIssue[];
  /** The file version the changes were computed from; pass it to `commit` as `expected`. */
  version: string | null;
}

/** Everything needed to show and apply a migration of one config file. */
export async function previewMigration(
  filePath: string,
  schema: RootSchema,
  kind: SchemaKind,
  groups?: string[],
): Promise<MigrationPreview> {
  const doc = await readConfigFile(filePath);
  if (doc.errors.length > 0) throw new Error("The file has syntax errors. Fix them before migrating.");
  const result = migrateConfig(doc.data, groups);
  const changes = diffToChanges(doc.data, result.data);
  const newText = applyChanges(doc.text, changes);
  const { newIssues } = planChanges(doc, schema, changes, kind);

  let diffText = unifiedDiff(doc.text, newText);
  const secrets = findSecrets(doc.data)
    .map((s) => getAt(doc.data, s.path))
    .filter((v): v is string => typeof v === "string" && v.length >= 4);
  for (const secret of secrets) diffText = { ...diffText, text: diffText.text.split(secret).join(maskSecret(secret)) };

  return { changes, groups: result.groups, notes: result.notes, diff: diffText, newIssues, version: fileVersion(doc) };
}
