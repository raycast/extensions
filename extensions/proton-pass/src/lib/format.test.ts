import test from "node:test";
import assert from "node:assert/strict";
import {
  escapeMarkdown,
  formatFileSize,
  formatRelativeTime,
  hostnameOf,
  monospace,
  noteToMarkdown,
  toOpenableUrl,
  totpWithCountdown,
  websiteLabels,
} from "./format";

test("shows the hostname of a URL without www", () => {
  assert.equal(hostnameOf("https://www.example.com/login?next=/"), "example.com");
  assert.equal(hostnameOf("https://app.example.org"), "app.example.org");
  assert.equal(hostnameOf("example.com"), "example.com");
  assert.equal(hostnameOf("example.com/login"), "example.com");
  assert.equal(hostnameOf("not a url"), "not a url");
});

test("adds a scheme to URLs saved without one", () => {
  assert.equal(toOpenableUrl("example.com/login"), "https://example.com/login");
  assert.equal(toOpenableUrl("http://example.com"), "http://example.com");
  assert.equal(toOpenableUrl("ssh://example.com"), "ssh://example.com");
  assert.equal(toOpenableUrl("localhost:3000/login"), "https://localhost:3000/login");
  assert.equal(toOpenableUrl("example.com:8443"), "https://example.com:8443");
  assert.equal(toOpenableUrl("[::1]:3000/login"), "https://[::1]:3000/login");
  assert.equal(toOpenableUrl("mailto:hello@example.com"), "mailto:hello@example.com");
  assert.equal(toOpenableUrl("tel:123456"), "tel:123456");
});

test("formats modification dates relative to now", () => {
  const now = Date.parse("2026-06-15T12:00:00Z");
  assert.equal(formatRelativeTime("2026-03-15T12:00:00Z", now), "3 months ago");
  assert.equal(formatRelativeTime("2026-06-14T12:00:00Z", now), "yesterday");
  assert.equal(formatRelativeTime("2026-06-15T11:59:30Z", now), "just now");
  assert.equal(formatRelativeTime("2026-06-15T13:00:00Z", now), "just now");
  assert.equal(formatRelativeTime("not a date", now), undefined);
});

test("leaves URLs and plain text untouched when escaping markdown", () => {
  assert.equal(escapeMarkdown("https://example.com/path-to-page"), "https://example.com/path-to-page");
  assert.equal(escapeMarkdown("Example Inc."), "Example Inc.");
});

test("escapes characters that would change the markdown rendering", () => {
  assert.equal(escapeMarkdown("a*b_c`d"), "a\\*b\\_c\\`d");
  assert.equal(
    escapeMarkdown("# Title\n- item\n> quote\n12. step\n3) step"),
    "\\# Title\n\\- item\n\\> quote\n12\\. step\n3\\) step",
  );
  assert.equal(escapeMarkdown("[link](https://example.com)"), "\\[link\\](https://example.com)");
});

test("keeps the line breaks of notes", () => {
  assert.equal(noteToMarkdown("first line\nsecond line\r\nthird line"), "first line  \nsecond line  \nthird line");
});

test("tells websites on the same hostname apart by their path", () => {
  assert.deepEqual(websiteLabels(["https://example.com", "https://www.example.com/login/"]), [
    "example.com",
    "example.com/login",
  ]);
  assert.deepEqual(websiteLabels(["https://example.com/a", "https://example.org/b"]), ["example.com", "example.org"]);
  assert.deepEqual(websiteLabels(["example.com/login", "https://example.com/settings"]), [
    "example.com/login",
    "example.com/settings",
  ]);
  assert.deepEqual(
    websiteLabels(["https://example.com/a?team=1", "https://example.com/a?team=2", "https://example.com/b"]),
    ["example.com/a?team=1", "example.com/a?team=2", "example.com/b"],
  );
  assert.deepEqual(websiteLabels(["https://example.com/a", "https://example.com/a"]), [
    "example.com/a",
    "example.com/a",
  ]);
});

test("writes the TOTP countdown first, on two digits, in fixed-width characters, so that nothing moves", () => {
  assert.equal(totpWithCountdown("418 877", 9), "𝟶𝟿𝚜\u2002·\u2002𝟺𝟷𝟾 𝟾𝟽𝟽");
  assert.equal(totpWithCountdown("418 877", 30), "𝟹𝟶𝚜\u2002·\u2002𝟺𝟷𝟾 𝟾𝟽𝟽");
});

test("swaps only digits and s for their fixed-width forms", () => {
  assert.equal(monospace("0123456789s"), "𝟶𝟷𝟸𝟹𝟺𝟻𝟼𝟽𝟾𝟿𝚜");
  assert.equal(monospace("Code: 12 · ok"), "Code: 𝟷𝟸 · ok");
});

test("writes a file's size in the largest unit that fits, megabytes and gigabytes with a decimal below 10", () => {
  assert.equal(formatFileSize(0), "0 B");
  assert.equal(formatFileSize(512), "512 B");
  assert.equal(formatFileSize(1024), "1 KB");
  assert.equal(formatFileSize(86_016), "84 KB");
  assert.equal(formatFileSize(1_258_291), "1.2 MB");
  assert.equal(formatFileSize(5 * 1024 * 1024), "5 MB");
  assert.equal(formatFileSize(10.4 * 1024 * 1024), "10 MB");
  assert.equal(formatFileSize(3.5 * 1024 ** 3), "3.5 GB");
  // Never "1024 KB" or "10.0 MB": a size that rounds up to the next unit is written in it.
  assert.equal(formatFileSize(1024 * 1024 - 1), "1 MB");
  assert.equal(formatFileSize(9.99 * 1024 * 1024), "10 MB");
  assert.equal(formatFileSize(2048 * 1024 ** 3), "2048 GB");
});
