import Ajv2020, { ErrorObject, ValidateFunction } from "ajv/dist/2020";
import type { JsonPath } from "./config-file";
import type { RootSchema } from "./schema";

/** Validates config data against an OpenCode schema. */

export interface ValidationIssue {
  path: JsonPath;
  label: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

const compiled = new WeakMap<RootSchema, ValidateFunction>();

/**
 * OpenCode's schema references external documents (e.g. models.dev). Validation must work offline,
 * so those references are relaxed to "any value" instead of being fetched.
 */
function withoutExternalRefs(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(withoutExternalRefs);
  if (node === null || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "$ref" && typeof value === "string" && !value.startsWith("#")) continue;
    out[key] = withoutExternalRefs(value);
  }
  return out;
}

function validatorFor(schema: RootSchema): ValidateFunction {
  let validate = compiled.get(schema);
  if (!validate) {
    const ajv = new Ajv2020({
      strict: false,
      allErrors: true,
      allowUnionTypes: true,
      validateFormats: false,
      // Inlining would copy shared definitions into every use: the CLI schema references one
      // keybind definition ~250 times, which blows past Raycast's 100 MB heap limit.
      inlineRefs: false,
    });
    // The schema's own $schema/$id would make Ajv try to resolve meta-schemas it doesn't need.
    const { $schema: _metaSchema, $id: _id, ...body } = schema as RootSchema & { $schema?: string; $id?: string };
    void _metaSchema;
    void _id;
    validate = ajv.compile(withoutExternalRefs(body) as object);
    compiled.set(schema, validate);
  }
  return validate;
}

function toPath(instancePath: string): JsonPath {
  if (!instancePath) return [];
  return instancePath
    .slice(1)
    .split("/")
    .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"))
    .map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment));
}

function describe(error: ErrorObject): string {
  switch (error.keyword) {
    case "additionalProperties":
      return `Unknown key "${(error.params as { additionalProperty: string }).additionalProperty}"`;
    case "enum":
      return `Must be one of: ${(error.params as { allowedValues: unknown[] }).allowedValues.map(String).join(", ")}`;
    case "anyOf":
      return "Value doesn't match any allowed shape";
    default:
      return error.message ? error.message.charAt(0).toUpperCase() + error.message.slice(1) : error.keyword;
  }
}

export function validateConfig(schema: RootSchema, data: unknown): ValidationResult {
  const validate = validatorFor(schema);
  const valid = validate(data) as boolean;
  if (valid) return { valid, issues: [] };

  const errors = validate.errors ?? [];
  // `anyOf` failures produce one error per branch; when a path has more specific errors from a
  // branch that matched its type, the generic ones are noise. Keep the deepest error per path.
  const seen = new Set<string>();
  const issues: ValidationIssue[] = [];
  for (const error of errors) {
    const jsonPath = toPath(error.instancePath);
    if (error.keyword === "additionalProperties") {
      jsonPath.push((error.params as { additionalProperty: string }).additionalProperty);
    }
    const message = describe(error);
    const key = `${jsonPath.join("\u0000")}|${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    issues.push({ path: jsonPath, label: jsonPath.join(".") || "(root)", message });
  }
  return { valid, issues };
}
