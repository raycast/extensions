// Round 15, VM walk 6 (12-04, `/Volumes/MintVMs/runs/raycast-store-1204f/notes.txt`, shot 2 at 12:31:12Z): Mac Status's
// Files read "…" on each folder and "0 to sort" over them for about 45 s after opening, while Mint's dry runs
// (`organize.preview`) were on their way; then 58 / 44 / 14 to sort. A figure not yet known reads "…", never 0.
//
// The test evaluates Mac Status's own expressions (`free-disk-view.mts`): `toSortOf`, then the Files section's
// `subtitle={…}` as the view writes it, with each read's state as @raycast/utils holds it.
import assert from "node:assert/strict";
import test from "node:test";
import { MAC_STATUS_BODY, js, render, statusView } from "./free-disk-view.mts";
import { evaluate } from "./source-expression.mts";
import * as model from "../src/mint-model.ts";

const FOLDERS = ["/Users/y/Downloads", "/Users/y/Desktop", "/Users/y/Documents"].map((path) => ({ path }));

/** The Files section's subtitle, as the view computes it, with the previews read in `previews`. */
function filesLine(previews: { data?: Record<string, unknown>; isLoading: boolean }, savedCounts: Record<string, number> = {}) {
  const values = render(statusView, MAC_STATUS_BODY, ["toSortOf", "toSortTotal", "toSortLine"], {
    ...model,
    previews,
    savedCounts,
    folderList: FOLDERS,
  });
  const at = statusView.indexOf('title="Files"', MAC_STATUS_BODY);
  const open = statusView.indexOf("subtitle={", at) + "subtitle={".length;
  let depth = 1;
  let end = open;
  while (depth) {
    const char = statusView[end++];
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
  }
  return evaluate<string | undefined>(js(`(${statusView.slice(open, end - 1)})`), values);
}

const answer = (filesMoved: number) => ({ result: { filesMoved, alreadyInPlaceCount: 0 } });

test("walk 6: while Mint's dry runs are on their way, Files reads “…”, never “0 to sort”", () => {
  assert.equal(filesLine({ isLoading: true }), "…");
  // One folder's count from an earlier opening (`savedFolderProgress`), the others still on their way: still "…".
  assert.equal(filesLine({ isLoading: true }, { "/Users/y/Downloads": 58 }), "…");
});

test("every folder counted: the sum, as before; one ended without an answer: “—”, as its row says", () => {
  const all = { isLoading: false, data: Object.fromEntries(FOLDERS.map((folder, index) => [folder.path, answer([58, 14, 0][index])])) };
  assert.equal(filesLine(all), "72 to sort");
  const tidy = { isLoading: false, data: Object.fromEntries(FOLDERS.map((folder) => [folder.path, answer(0)])) };
  assert.equal(filesLine(tidy), "0 to sort");
  const oneFailed = {
    isLoading: false,
    data: { ...all.data, "/Users/y/Documents": { failed: "Your Mac is busy right now. Try again in a moment." } },
  };
  assert.equal(filesLine(oneFailed), "—");
});

test("no folders: no count", () => {
  assert.equal(model.filesToSort([]), undefined);
});
