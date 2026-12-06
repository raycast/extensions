const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { loadTypescript } = require("./load-typescript.cjs");

const qpdfModule = loadTypescript("src/lib/qpdf.ts");
const { isPdfEncrypted, unlockPdf } = qpdfModule;
const candidates = [process.env.QPDF_TEST_PATH, "/opt/homebrew/bin/qpdf", "/usr/local/bin/qpdf", "qpdf"].filter(
  Boolean,
);
const qpdf = candidates.find((candidate) => {
  try {
    execFileSync(candidate, ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
});

async function fixture(t, password = "test-password") {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "unlock-pdf-test-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const input = path.join(directory, "Bank statement 資料.pdf");
  const output = path.join(directory, "Bank statement 資料-unlocked.pdf");
  execFileSync(qpdf, ["--empty", "--encrypt", password, "owner-test-password", "256", "--", input]);
  return { directory, input, output };
}

const skip = qpdf ? false : "Install qpdf or set QPDF_TEST_PATH to run integration tests";

async function runUnlockCommand(pdfPaths, savedPasswords = []) {
  let toast;
  const launched = [];
  const main = loadTypescript("src/unlock-pdf.ts", {
    "@raycast/api": {
      getPreferenceValues: () => ({}),
      launchCommand: async (options) => launched.push(options),
      LaunchType: { UserInitiated: "userInitiated" },
      showToast: async (options) => (toast = options),
      Toast: { Style: { Animated: "animated", Failure: "failure", Success: "success" } },
    },
    "@raycast/utils": {},
    "./lib/output-path": loadTypescript("src/lib/output-path.ts"),
    "./lib/passwords": { getPasswords: async () => savedPasswords },
    "./lib/pdf-path": { resolvePdfPaths: async () => pdfPaths },
    "./lib/qpdf": qpdfModule,
    "./lib/qpdf-path": { resolveQpdfPath: async () => qpdf },
  }).default;
  await main();
  return { toast, launched };
}

test("offers Add Password when a PDF requires it and the library is empty", { skip }, async (t) => {
  const { input, output } = await fixture(t);
  const { toast, launched } = await runUnlockCommand([input]);
  assert.equal(toast.style, "failure");
  assert.equal(toast.title, "This PDF Requires a Password");
  assert.equal(toast.primaryAction.title, "Add Password");
  await toast.primaryAction.onAction();
  assert.deepEqual(launched, [{ name: "list-passwords", type: "userInitiated", context: { action: "add" } }]);
  await assert.rejects(fs.access(output), { code: "ENOENT" });
});

test("unlocks permission-only PDFs without prompting when the library is empty", { skip }, async (t) => {
  const { input, output } = await fixture(t, "");
  const { toast } = await runUnlockCommand([input]);
  assert.equal(toast.style, "success");
  assert.equal(toast.primaryAction, undefined);
  assert.ok(toast.message.includes(`${path.basename(input)} (No password needed)`));
  assert.equal(await isPdfEncrypted(output, qpdf), false);
});

test("offers Add Password for a mixed batch after unlocking the permission-only PDFs", { skip }, async (t) => {
  const protectedPdf = await fixture(t);
  const permissionOnlyPdf = await fixture(t, "");
  const { toast } = await runUnlockCommand([protectedPdf.input, permissionOnlyPdf.input]);
  assert.equal(toast.title, "Some PDFs unlocked");
  assert.match(toast.message, /1 unlocked, 0 already unlocked, 1 failed/);
  assert.equal(toast.primaryAction.title, "Add Password");
  assert.equal(await isPdfEncrypted(permissionOnlyPdf.output, qpdf), false);
});

test("reports the matching saved password name for each unlocked PDF in a mixed batch", { skip }, async (t) => {
  const bank = await fixture(t, "bank-secret");
  const work = await fixture(t, "work-secret");
  const failed = await fixture(t, "unknown-secret");
  const workInput = path.join(work.directory, "Payslip.pdf");
  await fs.rename(work.input, workInput);
  const { toast } = await runUnlockCommand(
    [workInput, bank.input, failed.input],
    [
      { name: "Bank statements", password: "bank-secret" },
      { name: "Payroll", password: "work-secret" },
    ],
  );

  assert.equal(toast.title, "Some PDFs unlocked");
  assert.ok(toast.message.includes("Payslip.pdf (Payroll)"));
  assert.ok(toast.message.includes(`${path.basename(bank.input)} (Bank statements)`));
  assert.match(toast.message, /2 unlocked, 0 already unlocked, 1 failed/);
  assert.doesNotMatch(toast.message, /bank-secret|work-secret|unknown-secret/);
});

test("detects password-protected PDFs without knowing their passwords", { skip }, async (t) => {
  const { input } = await fixture(t);
  assert.equal(await isPdfEncrypted(input, qpdf), true);
});

test("tries saved passwords and produces an unencrypted copy", { skip }, async (t) => {
  const { directory, input, output } = await fixture(t);
  const original = await fs.readFile(input);
  await unlockPdf(input, output, ["wrong", "test-password"], qpdf);
  assert.equal(await isPdfEncrypted(output, qpdf), false);
  assert.deepEqual(await fs.readFile(input), original);
  assert.equal((await fs.readdir(directory)).length, 2);
});

test("preserves Unicode, spaces, delimiters, and shell characters in passwords", { skip }, async (t) => {
  const secret = "  Pä$$|||word '$() 🗝  ";
  const { input, output } = await fixture(t, secret);
  await unlockPdf(input, output, [secret], qpdf);
  assert.equal(await isPdfEncrypted(output, qpdf), false);
});

test("can remove permission-only encryption with an empty user password", { skip }, async (t) => {
  const { input, output } = await fixture(t, "");
  await unlockPdf(input, output, ["unrelated"], qpdf);
  assert.equal(await isPdfEncrypted(output, qpdf), false);
});

test("a wrong password leaves the original intact and cleans temporary files", { skip }, async (t) => {
  const { directory, input, output } = await fixture(t);
  const original = await fs.readFile(input);
  await assert.rejects(unlockPdf(input, output, ["wrong"], qpdf), /invalid password/);
  assert.deepEqual(await fs.readFile(input), original);
  assert.deepEqual(await fs.readdir(directory), [path.basename(input)]);
});

test("does not overwrite an existing unlocked PDF and cleans temporary files", { skip }, async (t) => {
  const { directory, input, output } = await fixture(t);
  await fs.writeFile(output, "keep this file");
  await assert.rejects(unlockPdf(input, output, ["test-password"], qpdf), /already exists/);
  assert.equal(await fs.readFile(output, "utf8"), "keep this file");
  assert.equal((await fs.readdir(directory)).length, 2);
});

test("keeps an unlocked copy readable only by its owner on POSIX", { skip: skip || process.platform === "win32" }, async (t) => {
  const { input, output } = await fixture(t);
  await fs.chmod(input, 0o600);
  await unlockPdf(input, output, ["test-password"], qpdf);
  assert.equal((await fs.stat(output)).mode & 0o777, 0o600);
});

test("a blank suffix replaces the original only after successful decryption", { skip }, async (t) => {
  const { directory, input } = await fixture(t);
  if (process.platform !== "win32") await fs.chmod(input, 0o600);
  await unlockPdf(input, input, ["wrong", "test-password"], qpdf);
  assert.equal(await isPdfEncrypted(input, qpdf), false);
  assert.deepEqual(await fs.readdir(directory), [path.basename(input)]);
  if (process.platform !== "win32") assert.equal((await fs.stat(input)).mode & 0o777, 0o600);
});

test("failed decryption with a blank suffix leaves the encrypted original untouched", { skip }, async (t) => {
  const { directory, input } = await fixture(t);
  const original = await fs.readFile(input);
  await assert.rejects(unlockPdf(input, input, ["wrong"], qpdf), /invalid password/);
  assert.deepEqual(await fs.readFile(input), original);
  assert.equal(await isPdfEncrypted(input, qpdf), true);
  assert.deepEqual(await fs.readdir(directory), [path.basename(input)]);
});

test("malformed and missing PDFs fail inspection instead of being skipped", { skip }, async (t) => {
  const { directory } = await fixture(t);
  const malformed = path.join(directory, "broken.pdf");
  await fs.writeFile(malformed, "not a PDF");
  await assert.rejects(isPdfEncrypted(malformed, qpdf), /Could not inspect/);
  await assert.rejects(isPdfEncrypted(path.join(directory, "missing.pdf"), qpdf), /Could not inspect/);
});
