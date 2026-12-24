import { stat } from "node:fs/promises";
import { dirname } from "node:path";

export async function terminalDirectory(filepath: string) {
  return (await stat(filepath)).isDirectory() ? filepath : dirname(filepath);
}
