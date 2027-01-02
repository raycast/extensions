import { realpath, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";

export function literal(value: string) {
  if (typeof value !== "string" || !value.trim() || /^[-@]/.test(value.trimStart()) ||
      value.includes("\0") || Buffer.byteLength(value) > 32768) {
    throw new Error("Provide inline text up to 32 KiB without a leading - or @.");
  }
  return value;
}

export function objectArgument(value: string) {
  literal(value);
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return JSON.stringify(parsed);
  } catch {
    // Avoid including potentially private JSON in parse errors.
  }
  throw new Error("Provide an inline JSON object.");
}

export async function checkFiles(paths: string[]) {
  let total = 0;
  for (const path of paths) {
    try {
      if (!isAbsolute(path) || await realpath(path) !== path) throw new Error();
      const file = await stat(path);
      total += file.size;
      if (!file.isFile() || total > 20 * 1024 * 1024) throw new Error();
    } catch {
      throw new Error("Use absolute, canonical paths to regular files totaling at most 20 MiB.");
    }
  }
}

export function review(message: string, input: object) {
  return {
    message,
    info: Object.entries(input).filter(([, value]) => value !== undefined)
      .map(([name, value]) => ({ name, value: JSON.stringify(value) })),
  };
}
