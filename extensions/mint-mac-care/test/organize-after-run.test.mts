// Round 15, VM walk 6 (12-04, `/Volumes/MintVMs/runs/raycast-store-1204f/notes.txt` A1, `evidence/walk/A1d`, `A1e`):
// Organize a Folder › Desktop, "14 to sort", ↵ Organize Desktop at 12:34:10Z; Mint moved the 14 files at 12:34:15Z
// (`evidence/final/activity.jsonl`). About 5 s later the row read "14 to sort" again and offered ↵ Organize Desktop;
// Mac Status later read Desktop "Tidy". After the run the row cleared its plan and asked Mint again, and while Mint
// looked, the preview from before the run stood in (`result = plan ?? preview.data?.result`).
//
// The test evaluates FolderRow's own `const`s (`free-disk-view.mts`) in each state of that sequence, with the preview
// read as @raycast/utils holds it (its last data kept while it looks again).
import assert from "node:assert/strict";
import test from "node:test";
import { js, render } from "./free-disk-view.mts";
import { evaluate, viewSource } from "./source-expression.mts";
import * as model from "../src/mint-model.ts";

const view = viewSource("mint-organize.tsx");
const ROW = view.indexOf("function FolderRow(");

type Result = { filesMoved: number; categoryCounts: Record<string, number> };
const before: Result = { filesMoved: 14, categoryCounts: { Other: 8, Screenshots: 6 } };
const after: Result = { filesMoved: 0, categoryCounts: {} };

/** FolderRow's count, and whether it offers ↵ Organize (its own condition), in one state. */
function row(state: {
  plan?: Result;
  spent?: Result;
  preview: { data?: { result: Result }; error?: Error; isLoading: boolean };
}) {
  const values = render(view, ROW, ["counted", "result", "toSort", "ready", "busy"], {
    ...model,
    saved: 14,
    plan: state.plan,
    spent: state.spent,
    preview: state.preview,
    run: undefined,
    strike: { active: false },
  });
  const offer = /\{(!busy && ready && [^?]+) \? \(\s*<Action\s+title=\{`Organize/.exec(view)?.[1];
  assert.ok(offer, "the row's ↵ Organize condition");
  return { toSort: values.toSort as number | undefined, offers: Boolean(evaluate(js(`(${offer})`), values)) };
}

test("walk 6 A1: after Organize, the row never shows the count from before the run, nor offers ↵ Organize on it", () => {
  // Opened: the preview answers 14.
  assert.deepEqual(row({ preview: { data: { result: before }, isLoading: false } }), { toSort: 14, offers: true });
  // The run ended; Mint is looking again, the old preview still held by the read.
  assert.deepEqual(row({ spent: before, preview: { data: { result: before }, isLoading: true } }), {
    toSort: undefined,
    offers: false,
  });
  // Mint's fresh answer: tidy.
  assert.deepEqual(row({ spent: before, preview: { data: { result: after }, isLoading: false } }), {
    toSort: 0,
    offers: false,
  });
  // Looked at again, by hand or after a change: the count stays drawn, and ↵ waits for the answer.
  assert.deepEqual(row({ preview: { data: { result: before }, isLoading: true } }), { toSort: 14, offers: false });
  const error = new Error("no answer");
  assert.deepEqual(row({ preview: { data: { result: before }, error, isLoading: false } }), {
    toSort: 14,
    offers: false,
  });
  // Files arrived since: a fresh count is offered again.
  const more = { filesMoved: 3, categoryCounts: { Other: 3 } };
  assert.deepEqual(row({ spent: before, preview: { data: { result: more }, isLoading: false } }), {
    toSort: 3,
    offers: true,
  });
});

test("through the run, the plan on screen stays the count", () => {
  assert.equal(model.organizeCount({ plan: before, preview: before, saved: 14 }).toSort, 14);
  assert.equal(model.organizeCount({ saved: 9 }).toSort, 9);
  assert.equal(model.organizeCount({ spent: before, saved: 14 }).toSort, undefined);
});

test("the walk of 12-31: a template's change clears the old folders at once, and Every File is never blank", () => {
  const change = view.slice(
    view.indexOf("async function setTemplate("),
    view.indexOf("return (", view.indexOf("async function setTemplate(")),
  );
  const cleared = change.indexOf("setSpent(preview.data?.result");
  assert.ok(cleared > 0 && cleared < change.indexOf("organize.configure"), "cleared before Mint is asked");
  assert.ok(change.indexOf("setSpent(before)") > change.indexOf("catch"), "a change Mint refused brings them back");
  // While Mint answers: neither the old folders nor the count kept from before.
  assert.deepEqual(model.organizeCount({ preview: before, spent: before, saved: 14 }), {
    result: undefined,
    toSort: undefined,
  });
  // Every File lists the row's own preview meanwhile, and says so when there is none.
  assert.match(view, /known=\{busy \? undefined : result\}/);
  assert.match(view, /const result = preview\.error \? undefined : \(preview\.data\?\.result \?\? known\);/);
  assert.match(view, /preview\.isLoading && !result \? <AskingMintRow/);
});

test("↵ Organize goes only by the preview Mint just answered (Raycast's review of #36375)", () => {
  const data = { result: before };
  assert.equal(model.actablePreview({ data, isLoading: false }), before);
  assert.equal(model.actablePreview({ data, isLoading: true }), undefined, "asked again: the old one only stays drawn");
  assert.equal(model.actablePreview({ data, error: new Error("no answer"), isLoading: false }), undefined);
  assert.equal(model.actablePreview({ isLoading: false }), undefined, "the row's own preview, drawn meanwhile");
  assert.equal(model.actablePreview({ data, isLoading: false }, before), undefined, "a run already used it");
  // Both places that offer it ask this, and hand over the very preview it is offered for.
  assert.equal(view.match(/onAction=\{\(\) => organize\(ready\)\}/g)?.length, 2);
  assert.match(view, /const ready = actablePreview\(preview, spent\);/);
  assert.match(view, /const ready = actablePreview\(preview\);/);
  assert.doesNotMatch(view, /onAction=\{organize\}/);
});

test("a preview that failed offers Try Again on ↵ (the walk of 2027-01-01)", () => {
  const page = view.slice(view.indexOf("function OrganizePreview("));
  assert.match(page, /const failed = Boolean\(preview\.error\) && !preview\.isLoading;/);
  assert.match(page, /<ActionPanel>\s*\{failed \? <Action title="Try Again"/);
});
