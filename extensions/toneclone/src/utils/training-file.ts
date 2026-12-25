import { open } from "node:fs/promises";
import { basename, extname } from "node:path";
import { ALLOWED_FILE_TYPES, MAX_FILE_SIZE } from "../types";

/** Validate training input before sending any bytes to ToneClone. */
function validateFile(filePath: string, size: number) {
  const filename = basename(filePath);
  const extension = extname(filename).toLowerCase();
  if (!ALLOWED_FILE_TYPES.includes(extension)) {
    throw new Error(
      `File type ${extension || "(none)"} is not supported. Allowed types: ${ALLOWED_FILE_TYPES.join(", ")}`,
    );
  }
  if (size > MAX_FILE_SIZE) {
    throw new Error(
      `File size (${Math.round(size / 1024 / 1024)}MB) exceeds maximum allowed size (${MAX_FILE_SIZE / 1024 / 1024}MB)`,
    );
  }
  return { filename, extension };
}

// Bound the read even if the file grows after the size check.
export async function readTrainingFile(filePath: string): Promise<File> {
  const handle = await open(filePath, "r");
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error("Choose a regular file");
    validateFile(filePath, stat.size);
    const bytes = new Uint8Array(stat.size + 1);
    let total = 0;
    while (total < bytes.length) {
      const { bytesRead } = await handle.read(bytes, total, bytes.length - total, total);
      if (!bytesRead) break;
      total += bytesRead;
    }
    if (total !== stat.size) throw new Error("File changed during upload. Please retry.");
    return trainingFile(filePath, bytes.subarray(0, total));
  } finally {
    await handle.close();
  }
}

export function trainingFile(filePath: string, bytes: Uint8Array): File {
  const { filename, extension } = validateFile(filePath, bytes.length);
  const types: Record<string, string> = {
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".markdown": "text/markdown",
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
  return new File([new Uint8Array(bytes)], filename, { type: types[extension] });
}
