export type SecretFormat = "plain" | "json" | "yaml" | "env" | "shell";

export const VARIABLE_NAME_ERROR = "Enter a variable name that starts with a letter or underscore.";
const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u;

export function formatSecret(
  value: string,
  format: SecretFormat,
  variableName: string,
): { ok: true; text: string } | { ok: false; message: typeof VARIABLE_NAME_ERROR } {
  if (format === "plain") {
    return { ok: true, text: value };
  }
  if (!VARIABLE_NAME.test(variableName)) {
    return { ok: false, message: VARIABLE_NAME_ERROR };
  }
  if (format === "json") {
    return { ok: true, text: JSON.stringify({ [variableName]: value }) };
  }
  if (format === "yaml") {
    return { ok: true, text: `${variableName}: ${yamlDoubleQuote(value)}` };
  }
  const quoted = `'${value.replaceAll("'", "'\\''")}'`;
  if (format === "env") {
    return { ok: true, text: `${variableName}=${quoted}` };
  }
  return { ok: true, text: `export ${variableName}=${quoted}` };
}

export function formatSecretBatch(
  values: readonly string[],
  format: SecretFormat,
  variableName: string,
): { ok: true; text: string } | { ok: false; message: typeof VARIABLE_NAME_ERROR } {
  if (values.length === 0) {
    return { ok: true, text: "" };
  }
  if (format === "plain") {
    return { ok: true, text: values.join("\n") };
  }
  if (!VARIABLE_NAME.test(variableName)) {
    return { ok: false, message: VARIABLE_NAME_ERROR };
  }
  if (values.length === 1) {
    return formatSecret(values[0] ?? "", format, variableName);
  }
  if (format === "json") {
    return { ok: true, text: JSON.stringify({ [variableName]: values }) };
  }
  if (format === "yaml") {
    const lines = values.map((value) => `  - ${yamlDoubleQuote(value)}`);
    return { ok: true, text: `${variableName}:\n${lines.join("\n")}` };
  }
  const lines = values.map((value, index) => {
    const quoted = `'${value.replaceAll("'", "'\\''")}'`;
    const name = `${variableName}_${index + 1}`;
    return format === "env" ? `${name}=${quoted}` : `export ${name}=${quoted}`;
  });
  return { ok: true, text: lines.join("\n") };
}

function yamlDoubleQuote(value: string): string {
  let escaped = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (character === "\\") {
      escaped += "\\\\";
    } else if (character === '"') {
      escaped += '\\"';
    } else if (character === "\n") {
      escaped += "\\n";
    } else if (character === "\r") {
      escaped += "\\r";
    } else if (character === "\t") {
      escaped += "\\t";
    } else if (code < 0x20) {
      escaped += `\\u${code.toString(16).padStart(4, "0")}`;
    } else {
      escaped += character;
    }
  }
  return `"${escaped}"`;
}
