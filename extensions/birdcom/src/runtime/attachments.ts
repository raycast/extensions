import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { FieldError } from "./forms";
import type { Field, Values } from "./types";

// The public email attachment contract specifies decimal MB and counts base64
// content. Keep this preflight conservative; Bird still validates rendered templates.
const maxMessageBytes = 20_000_000;

export function validateEmailSize(body: Values): void {
  if (Buffer.byteLength(JSON.stringify(body), "utf8") > maxMessageBytes)
    throw new FieldError(
      "attachments",
      "The message exceeds 20 MB, including encoded attachments. Reduce its body or attachments.",
    );
}

export async function loadFiles(fields: Field[], values: Values, prefix = ""): Promise<Values> {
  const prepared = { ...values };
  let total = 0;
  async function visit(fields: Field[], prefix: string) {
    for (const field of fields) {
      const key = prefix + field.name;
      if (field.kind === "object") {
        await visit(field.fields ?? [], key + ".");
        continue;
      }
      const paths = values[key];
      if (field.kind !== "files" || !Array.isArray(paths) || !paths.every((path) => typeof path === "string")) continue;
      if (field.maxItems !== undefined && paths.length > field.maxItems)
        throw new FieldError(key, `Select no more than ${field.maxItems} files.`);
      const attachments = [];
      for (const path of paths) {
        const info = await stat(path);
        if (!info.isFile()) throw new FieldError(key, "Select files, not folders.");
        if (4 * Math.ceil(info.size / 3) + total > maxMessageBytes)
          throw new FieldError(
            key,
            "The selected files exceed Bird's 20 MB message limit. Use smaller files to leave room for encoding and the message body.",
          );
        const bytes = await readFile(path);
        const content = bytes.toString("base64");
        total += content.length;
        if (total > maxMessageBytes) throw new FieldError(key, "The selected files exceed Bird's 20 MB message limit.");
        attachments.push({
          filename: basename(path),
          ...((values[key + ".options"] as Record<string, Values> | undefined)?.[path] ?? {}),
          content,
        });
      }
      prepared[key] = attachments;
    }
  }
  await visit(fields, prefix);
  return prepared;
}
