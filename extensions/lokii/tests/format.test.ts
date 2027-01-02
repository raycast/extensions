import assert from "node:assert/strict";
import test from "node:test";
import { abbreviatePath, formatBytes, formatFileKind, formatResultTitle, formatTimestamp, parentDir } from "../src/lib/format";

test("formatBytes uses decimal SI units matching macOS Finder", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(-10), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1500), "1.5 KB");
  assert.equal(formatBytes(1_000_000), "1 MB");
  assert.equal(formatBytes(256_400_000), "256 MB");
  assert.equal(formatBytes(2_400_000_000), "2.4 GB");
});

test("abbreviatePath handles home boundaries safely without corrupting lookalike prefixes", () => {
  assert.equal(abbreviatePath("/Users/alice", "/Users/alice"), "~");
  assert.equal(abbreviatePath("/Users/alice/Documents/spec.md", "/Users/alice/"), "~/Documents/spec.md");
  assert.equal(abbreviatePath("/Users/alice2/file.txt", "/Users/alice"), "/Users/alice2/file.txt");
  assert.equal(abbreviatePath("/Volumes/NAS/video.mkv", "/Users/alice"), "/Volumes/NAS/video.mkv");
});

test("formatResultTitle combines localized display name only when distinct", () => {
  assert.equal(formatResultTitle({ name: "WeChat.app", displayName: "微信" }), "微信 (WeChat.app)");
  assert.equal(formatResultTitle({ name: "Notes.app", displayName: "Notes.app" }), "Notes.app");
  assert.equal(formatResultTitle({ name: "report.pdf", displayName: undefined }), "report.pdf");
});

test("formatFileKind handles folders, app bundles, and extensions", () => {
  assert.equal(formatFileKind({ name: "Lokii.app", isDir: true, extension: "" }), "Application");
  assert.equal(formatFileKind({ name: "Downloads", isDir: true, extension: "" }), "Folder");
  assert.equal(formatFileKind({ name: "report.pdf", isDir: false, extension: "pdf" }), "PDF File");
  assert.equal(formatFileKind({ name: "Makefile", isDir: false, extension: "" }), "File");
});

test("parentDir and formatTimestamp handle edge cases", () => {
  assert.equal(parentDir("/"), "/");
  assert.equal(parentDir("/Users/alice/Documents/a.txt"), "/Users/alice/Documents");
  assert.equal(formatTimestamp(0), "Unavailable");
  assert.notEqual(formatTimestamp(1798860000), "Unavailable");
});
