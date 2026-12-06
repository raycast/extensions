import { execFile } from "node:child_process";
import { chmod, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { fingerprint } from "../../src/lib/filesystem/stat";
import { imageMetadata } from "../../src/lib/media/kit";
import { setMode } from "../../src/lib/macos/metadata";
import { runJxa } from "../../src/lib/native/jxa";
import { createJournal } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import { pdfInfo, pdfText, redactPdf, setPdfMetadata } from "../../src/lib/pdf/kit";
import { MAKE_TEST_PDF } from "../../src/lib/pdf/scripts";
import { inspectPrivacy } from "../../src/lib/security/inspect";
import { applyPreset, describeMode, modeString, octal, planPermissions } from "../../src/lib/security/permissions";
import { sanitizeInto } from "../../src/lib/security/sanitize";
import { entropy, luhn, mask, redactText, scanPaths, scanText } from "../../src/lib/security/secrets";
import { inspectSignature } from "../../src/lib/security/signature";
import { createEncryptedImage, isEncryptedImage, openEncryptedImage } from "../../src/lib/security/vault";
import { createMemoryStore } from "../../src/lib/storage/versioned";
import { fakeTrash, handlers, tempDir } from "../helpers";

const run = promisify(execFile);
const ctx = () => ({ handlers: handlers().handlers });
const created = (r: { status: string; path?: string }) => {
  if (r.status !== "created") throw new Error(`expected a created file, got ${r.status}`);
  return r.path as string;
};

async function gpsPhoto(path: string) {
  await runJxa(
    `ObjC.import("AppKit"); ObjC.import("ImageIO");
    function main(i) {
      const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, 40, 30, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
      const dest = $.CGImageDestinationCreateWithURL($.NSURL.fileURLWithPath(i.out), $("public.jpeg"), 1, $());
      const props = $.NSMutableDictionary.dictionary;
      const g = $.NSMutableDictionary.dictionary;
      g.setObjectForKey($(48.85), $("Latitude")); g.setObjectForKey($("N"), $("LatitudeRef"));
      g.setObjectForKey($(2.35), $("Longitude")); g.setObjectForKey($("E"), $("LongitudeRef"));
      props.setObjectForKey(g, $("{GPS}"));
      const t = $.NSMutableDictionary.dictionary; t.setObjectForKey($("Pocket Cam"), $("Model"));
      props.setObjectForKey(t, $("{TIFF}"));
      $.CGImageDestinationAddImage(dest, rep.CGImage, props);
      $.CGImageDestinationFinalize(dest);
      return true;
    }`,
    { out: path },
  );
  return path;
}

describe("secret detection", () => {
  it("finds common credentials and skips placeholders", () => {
    const text = [
      "AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE",
      `token: ${"ghp"}_aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789`,
      "-----BEGIN OPENSSH PRIVATE KEY-----",
      'const apiKey = "q8Zr2Lk9Xw3Vn7Pt5Hs1"',
      "PASSWORD=changeme",
      "DB_PASSWORD=${DB_PASSWORD}",
      "db = postgres://admin:hunter2pass@db.internal/app",
    ].join("\n");
    const found = scanText(text);
    expect(found.map((f) => f.rule)).toEqual([
      "aws-access-key",
      "github-token",
      "private-key",
      "assigned-secret",
      "url-credentials",
    ]);
    expect(found[0]).toMatchObject({ line: 1, column: 19, severity: "high" });
    expect(found[0].preview).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(found[4].preview).toContain("postgres://admin:");
  });

  it("finds personal data only when asked, with checks", () => {
    const text =
      "mail me at jane@example.org, card 4111 1111 1111 1111, not 1234 5678 9012 3456, IBAN DE89 3704 0044 0532 0130 00";
    expect(scanText(text)).toEqual([]);
    expect(scanText(text, { personal: true }).map((f) => f.rule)).toEqual(["email", "card-number", "iban"]);
    expect(luhn("4111111111111111")).toBe(true);
    expect(luhn("1234567890123456")).toBe(false);
    expect(entropy("aaaa")).toBe(0);
    expect(entropy("abcd")).toBe(2);
    expect(mask("sk_live_abcdef123456")).toBe("sk_••••••••••••••456");
    expect(mask("short")).toBe("•••••");
  });

  it("redacts text and scans folders, skipping dependencies", async () => {
    expect(redactText("hi jane@example.org, key AKIAIOSFODNN7EXAMPLE, project Falcon", { terms: ["falcon"] })).toEqual({
      text: "hi [REDACTED], key [REDACTED], project [REDACTED]",
      count: 3,
    });
    const dir = await tempDir();
    await mkdir(join(dir, "node_modules"));
    await writeFile(join(dir, ".env"), `STRIPE=${["sk", "live", "a".repeat(24)].join("_")}1\n`);
    await writeFile(join(dir, "node_modules", "x.js"), "AKIAIOSFODNN7EXAMPLE");
    await writeFile(join(dir, "clean.txt"), "nothing to see");
    const { files, scanned } = await scanPaths([dir]);
    expect(scanned).toBe(2);
    expect(files.map((f) => f.path.split("/").pop())).toEqual([".env"]);
    expect(files[0].findings[0].label).toBe("Stripe secret key");
  });
});

describe("encrypted disk images", () => {
  it("protects files with a password and opens them again", { timeout: 180_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "plan.txt"), "top secret");
    await mkdir(join(dir, "photos"));
    await writeFile(join(dir, "photos", "a.jpg"), "jpeg bytes");
    await expect(createEncryptedImage([join(dir, "plan.txt")], "short", ctx())).rejects.toThrow(/8 characters/);
    const image = created(
      await createEncryptedImage([join(dir, "plan.txt"), join(dir, "photos")], "correct horse 1", ctx(), "Vault"),
    );
    expect(image).toBe(join(dir, "Vault.dmg"));
    expect(await isEncryptedImage(image)).toBe(true);
    expect((await readFile(image)).includes(Buffer.from("top secret"))).toBe(false);
    await expect(openEncryptedImage(image, "wrong password", ctx())).rejects.toMatchObject({ code: "wrong-password" });
    const opened = created(await openEncryptedImage(image, "correct horse 1", ctx()));
    expect(opened).toBe(join(dir, "Vault (opened)"));
    expect((await readdir(opened)).sort()).toEqual(["photos", "plan.txt"]);
    expect(await readFile(join(opened, "photos", "a.jpg"), "utf8")).toBe("jpeg bytes");
  });
});

describe("privacy inspection and sanitizing", () => {
  it("reports and removes location, camera, author and download source", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    const photo = await gpsPhoto(join(dir, "trip.jpg"));
    const pdf = join(dir, "memo.pdf");
    await runJxa(MAKE_TEST_PDF, { output: pdf, pages: 1, text: "" });
    await setPdfMetadata(pdf, { author: "Jane Doe", title: "Memo" }, join(dir, ".bak"));
    await run("/usr/bin/xattr", ["-w", "com.apple.quarantine", "0081;00000000;Safari;", photo]);

    const photoReport = await inspectPrivacy(photo);
    expect(photoReport.findings.map((f) => f.label)).toEqual(
      expect.arrayContaining(["Location", "Camera", "Download marker"]),
    );
    expect(photoReport.findings[0]).toMatchObject({ label: "Location", severity: "high" });
    expect((await inspectPrivacy(pdf)).findings.map((f) => `${f.label}=${f.value}`)).toEqual(
      expect.arrayContaining(["Author=Jane Doe", "Title=Memo"]),
    );

    const out = join(dir, "out");
    await mkdir(out);
    const items = await sanitizeInto([photo, pdf], out);
    expect(items.map((i) => i.output.split("/").pop())).toEqual(["trip.jpg", "memo.pdf"]);
    const [clean] = await imageMetadata([join(out, "trip.jpg")]);
    expect(clean.latitude).toBeUndefined();
    expect(clean.model).toBeUndefined();
    const { stdout } = await run("/usr/bin/xattr", [join(out, "trip.jpg")]);
    expect(stdout).not.toContain("quarantine");
    expect((await pdfInfo([join(out, "memo.pdf")]))[0]).toMatchObject({ author: "", title: "", pages: 1 });
    expect((await inspectPrivacy(join(out, "trip.jpg"))).findings).toEqual([]);
  });

  it("sanitizes folders recursively", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "src", "deep"), { recursive: true });
    await writeFile(join(dir, "src", "deep", "notes.txt"), "hello");
    const out = join(dir, "out");
    await mkdir(out);
    const items = await sanitizeInto([join(dir, "src")], out);
    expect(items).toHaveLength(1);
    expect(await readFile(join(out, "src", "deep", "notes.txt"), "utf8")).toBe("hello");
  });
});

describe("PDF redaction", () => {
  it("blacks out terms and flattens pages so the text is gone", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    const pdf = join(dir, "contract.pdf");
    await runJxa(MAKE_TEST_PDF, { output: pdf, pages: 2, text: "Falcon" });
    const { result, covered } = await redactPdf(pdf, ["Falcon"], ctx());
    expect(covered).toBe(2);
    const out = created(result);
    expect(out).toBe(join(dir, "contract (redacted).pdf"));
    expect((await pdfText(out)).join("").trim()).toBe("");
    expect((await pdfInfo([out]))[0].pages).toBe(2);
    await expect(redactPdf(pdf, ["Nowhere"], ctx())).rejects.toThrow(/wasn't found|None of/);
    await expect(redactPdf(pdf, [" "], ctx())).rejects.toThrow(/Nothing/);
  });
});

describe("permissions", () => {
  it("describes and plans modes", async () => {
    expect(modeString(0o754)).toBe("-rwxr-xr--");
    expect(modeString(0o700, true)).toBe("drwx------");
    expect(octal(0o100644)).toBe("644");
    expect(describeMode(0o640)).toBe("You: read and change · Group: read · Everyone: not open");
    expect(applyPreset(0o644, "private", false)).toBe(0o600);
    expect(applyPreset(0o755, "private", false)).toBe(0o700);
    expect(applyPreset(0o755, "private", true)).toBe(0o700);
    expect(applyPreset(0o600, "shared-read", false)).toBe(0o644);
    expect(applyPreset(0o644, "read-only", false)).toBe(0o444);
    expect(applyPreset(0o644, "executable", false)).toBe(0o755);
    expect(applyPreset(0o600, "executable", false)).toBe(0o700);
    expect(applyPreset(0o755, "not-executable", false)).toBe(0o644);
    const dir = await tempDir();
    await writeFile(join(dir, "s.sh"), "#!/bin/sh");
    await chmod(join(dir, "s.sh"), 0o644);
    expect(await planPermissions([join(dir, "s.sh")], "executable")).toEqual([
      { path: join(dir, "s.sh"), isDir: false, from: 0o644, to: 0o755 },
    ]);
  });

  it("changes permissions undoably", async () => {
    const dir = await tempDir();
    const file = join(dir, "key.pem");
    await writeFile(file, "k");
    await chmod(file, 0o644);
    await setMode(file, 0o600);
    const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 });
    const op = (await journal.record({
      type: "metadata",
      label: "Only me",
      items: [{ path: file, fingerprint: (await fingerprint(file))!, previous: { mode: 0o644 } }],
    }))!;
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    const result = await undoOperation(op, fakeTrash().trash);
    expect(result.summary).toMatch(/permissions/);
    expect((await stat(file)).mode & 0o777).toBe(0o644);
  });
});

describe("signatures", () => {
  it("reads code signatures", { timeout: 60_000 }, async () => {
    const signed = await inspectSignature("/bin/ls");
    expect(signed.signed).toBe(true);
    expect(signed.identifier).toBe("com.apple.ls");
    const dir = await tempDir();
    await writeFile(join(dir, "tool.sh"), "#!/bin/sh\necho hi\n");
    expect((await inspectSignature(join(dir, "tool.sh"))).signed).toBe(false);
  });
});
