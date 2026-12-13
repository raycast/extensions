import type { ConfigDocument } from "./config-file";
import { DeprecatedUsage, findDeprecated, RootSchema } from "./schema";
import { ValidationIssue, validateConfig } from "./validate";

/** What the UI needs to know about one config file at a glance. */
export interface ConfigHealth {
  parseErrors: string[];
  outdated: DeprecatedUsage[];
  issues: ValidationIssue[];
  /** Top-level keys set in the file, `$schema` excluded. */
  keys: string[];
  hasSchemaReference: boolean;
}

export function checkHealth(doc: ConfigDocument, schema: RootSchema): ConfigHealth {
  const keys = Object.keys(doc.data).filter((k) => k !== "$schema");
  if (!doc.exists) return { parseErrors: [], outdated: [], issues: [], keys, hasSchemaReference: false };
  if (doc.errors.length > 0) {
    return {
      parseErrors: doc.errors.map((e) => `${e.message} at offset ${e.offset}`),
      outdated: [],
      issues: [],
      keys,
      hasSchemaReference: "$schema" in doc.data,
    };
  }
  return {
    parseErrors: [],
    outdated: findDeprecated(schema, doc.data),
    issues: validateConfig(schema, doc.data).issues,
    keys,
    hasSchemaReference: "$schema" in doc.data,
  };
}
