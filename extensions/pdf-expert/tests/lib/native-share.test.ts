import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { listSharingServices, shareFile } from "../../src/lib/share";

// Runs the real NSSharingService lookups. Nothing here opens a share sheet:
// the sharing calls are made with inputs that must be rejected up front.
describe.runIf(process.platform === "darwin")("native sharing (macOS)", () => {
  let dir: string;
  let pdfPath: string;

  beforeAll(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), "pdf-expert-share-")));
    pdfPath = join(dir, "example.pdf");
    writeFileSync(pdfPath, "%PDF-1.4\n%%EOF\n");
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("lists the system sharing services for a PDF", async () => {
    const services = await listSharingServices(pdfPath);
    expect(Array.isArray(services)).toBe(true);
    for (const service of services) {
      expect(service.id).toEqual(expect.any(String));
      expect(service.title.length).toBeGreaterThan(0);
    }
    expect(new Set(services.map((s) => s.id)).size).toBe(services.length);
  });

  it("exports each service's icon as a PNG when given an icon directory", async () => {
    const iconDir = join(dir, "icons");
    const services = await listSharingServices(pdfPath, iconDir);
    for (const service of services) {
      expect(service.iconPath?.startsWith(iconDir)).toBe(true);
      expect(readFileSync(service.iconPath as string).subarray(1, 4).toString()).toBe("PNG");
    }
  });

  it("rejects a file that does not exist", async () => {
    await expect(shareFile(join(dir, "missing.pdf"), "com.apple.share.AirDrop.send")).rejects.toThrow(
      /File not found/,
    );
  });

  it("rejects a sharing service that does not exist", async () => {
    await expect(shareFile(pdfPath, "invalid.example.no-such-service")).rejects.toThrow(/not available/);
  });
});
