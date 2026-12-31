import { statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { ApiCost } from "@/api/cost";
import { PendingTaskError } from "@/api/request";

const EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png"];
const MAX_SIZE = 15 * 1024 * 1024;

/** Why inFakt would not take a file. */
export function costFileError({ name, size }: { name: string; size: number }) {
  if (!EXTENSIONS.includes(path.extname(name).toLowerCase())) return `${name} is not a PDF, JPG or PNG file`;
  if (size === 0) return `${name} is empty`;
  if (size > MAX_SIZE) return `${name} is larger than 15 MB`;
}

/** Returns undefined for a file that is missing or cannot be accessed. */
function sizeOf(file: string) {
  try {
    return statSync(file).size;
  } catch {
    return undefined;
  }
}

/** The first problem with the files chosen in the form. */
export function costFilesError(files: string[] = []) {
  if (files.length === 0) return "Choose at least one file";

  for (const file of files) {
    const name = path.basename(file);
    const size = sizeOf(file);
    if (size === undefined) return `${name} could not be read`;

    const error = costFileError({ name, size });
    if (error) return error;
  }
}

export type UploadResult = {
  uploaded: string[];
  failed: { file: string; error: Error }[];
  /** Files inFakt may have taken without confirming it. */
  unconfirmed: string[];
};

/** Uploads files one by one, so that each has a result of its own. */
export async function uploadCostFiles(files: string[], upload = ApiCost.upload): Promise<UploadResult> {
  const result: UploadResult = { uploaded: [], failed: [], unconfirmed: [] };

  for (const file of files) {
    try {
      await upload(path.basename(file), await readFile(file));
      result.uploaded.push(file);
    } catch (error) {
      if (error instanceof PendingTaskError) result.unconfirmed.push(file);
      else result.failed.push({ file, error: error instanceof Error ? error : new Error(String(error)) });
    }
  }
  return result;
}

/** What to say when not every file was uploaded. */
export function uploadSummary({ uploaded, failed, unconfirmed }: UploadResult) {
  if (unconfirmed.length > 0) {
    const names = unconfirmed.map((file) => path.basename(file)).join(", ");
    return { title: "inFakt did not confirm the result", message: `Check in inFakt whether it has ${names}` };
  }

  const [{ file, error }] = failed;
  return {
    title: uploaded.length
      ? `Uploaded ${uploaded.length} of ${uploaded.length + failed.length} files`
      : "Failed to upload 😥",
    message: `${path.basename(file)}: ${error.message}`,
  };
}
