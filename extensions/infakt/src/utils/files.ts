import { writeFile } from "node:fs/promises";
import path from "node:path";

import type { InvoiceObject } from "@/types/invoice";

/** Document numbers contain slashes, which a file name cannot. */
export function safeFileName(name: string) {
  return name.replace(/[/\\:]/g, "-");
}

export function invoiceFileName({ uuid, number }: Pick<InvoiceObject, "uuid" | "number">) {
  return `Faktura ${safeFileName(number || uuid)}.pdf`;
}

/** Saves a file next to the ones already in the folder, adding "(1)" to the name when it is taken. */
export async function saveFile(folder: string, fileName: string, content: Uint8Array) {
  const { name, ext } = path.parse(fileName);

  for (let copy = 0; ; copy++) {
    const file = path.join(folder, copy ? `${name} (${copy})${ext}` : fileName);
    try {
      await writeFile(file, content, { flag: "wx" });
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}
