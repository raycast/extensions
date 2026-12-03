import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const preferences = vi.hoisted(() => ({ values: {} as Record<string, string> }));
vi.mock("@raycast/api", () => ({
  getPreferenceValues: () => preferences.values,
  getSelectedFinderItems: async () => [],
}));

import { cloudConfirmation, readResultText, resolveFiles, runForAI } from "../src/lib/ai";
import { compress, pdfToMarkdown } from "../src/lib/tools";

let folder: string;
let server: http.Server;

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "stirling-ai-")));
  await writeFile(join(folder, "report.pdf"), "%PDF-1.7 source");
});

afterEach(async () => {
  server?.closeAllConnections();
  server?.close();
  await rm(folder, { recursive: true, force: true });
});

async function serve(type: string, body: string, fileName: string) {
  server = http.createServer((request, response) => {
    if (request.method === "GET") return response.writeHead(404).end();
    request.resume().on("end", () => {
      response.writeHead(200, { "Content-Type": type, "Content-Disposition": `attachment; filename="${fileName}"` });
      response.end(body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  preferences.values = { backend: "selfHosted", selfHostedUrl: `http://127.0.0.1:${port}` };
}

test("named files must exist and have a supported extension", async () => {
  expect(await resolveFiles([join(folder, "report.pdf")], [".pdf"])).toEqual({ files: [join(folder, "report.pdf")] });
  expect((await resolveFiles([join(folder, "missing.pdf")], [".pdf"])).problem).toContain("do not exist");
  expect((await resolveFiles(["report.pdf"], [".pdf"])).problem).toContain("do not exist");
  expect((await resolveFiles([join(folder, "report.pdf")], [".docx"])).problem).toContain("Unsupported");
  expect((await resolveFiles([], [".pdf"])).problem).toContain("selected in Finder");
});

test("the AI gets the saved paths", async () => {
  await serve("application/pdf", "%PDF-1.7 result", "report.pdf");
  const result = await runForAI([compress(join(folder, "report.pdf"), 5)]);
  expect(result).toEqual({ savedFiles: [join(folder, "report-compressed.pdf")] });
});

test("the AI saves into the folder chosen in the preferences", async () => {
  await serve("application/pdf", "%PDF-1.7 result", "report.pdf");
  const results = join(folder, "results");
  await mkdir(results);
  preferences.values = { ...preferences.values, outputLocation: "folder", outputFolder: results };
  const result = await runForAI([compress(join(folder, "report.pdf"), 5)]);
  expect(result).toEqual({ savedFiles: [join(results, "report-compressed.pdf")] });
});

test("reading text saves nothing next to the source", async () => {
  await serve("text/markdown", "# Annual Report", "report.md");
  expect(await readResultText(pdfToMarkdown(join(folder, "report.pdf")))).toEqual({ text: "# Annual Report" });
  expect(await readdir(folder)).toEqual(["report.pdf"]);
});

test("a scanned PDF is reported as such instead of as empty text", async () => {
  await serve("text/markdown", "<image redacted: 596x842px, PNG>\n", "report.md");
  expect(await readResultText(pdfToMarkdown(join(folder, "report.pdf")))).toEqual({
    text: "",
    note: expect.stringContaining("ocr-pdf"),
  });
});

test("files sent to Stirling Cloud need a confirmation, files sent to your server do not", async () => {
  const paths = [join(folder, "report.pdf")];
  preferences.values = { backend: "selfHosted", selfHostedUrl: "http://127.0.0.1:1" };
  expect(await cloudConfirmation(paths, [".pdf"], "compress")).toBeUndefined();
  preferences.values = { backend: "cloud", cloudApiKey: "key" };
  expect(await cloudConfirmation(paths, [".pdf"], "compress")).toMatchObject({
    message: expect.stringContaining("Stirling Cloud"),
    info: [{ name: "Files", value: "report.pdf" }],
  });
});

test("a missing configuration is reported to the AI instead of thrown", async () => {
  preferences.values = { backend: "cloud" };
  expect(await runForAI([compress(join(folder, "report.pdf"), 5)])).toEqual({
    error: expect.stringContaining("API key"),
  });
});
