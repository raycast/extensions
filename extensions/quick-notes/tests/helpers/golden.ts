import fs from "node:fs";
import path from "node:path";

/** What the published version produced for the inputs in fixtures/legacy-input.ts. */
export interface Golden {
  about: string;
  slugs: [string, string][];
  serialized: [string, string][];
  exported: Record<string, string>;
  parsed: { name: string; result: Record<string, unknown> }[];
  sync: {
    name: string;
    notes: Record<string, unknown>[];
    staleFiles: string[];
    folderAfter: Record<string, string>;
  }[];
}

export const golden: Golden = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "tests", "fixtures", "legacy-golden.json"), "utf8"),
);
