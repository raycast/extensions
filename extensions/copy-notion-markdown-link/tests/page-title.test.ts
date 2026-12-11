import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { markdownLinkTitle, pageTitleFromWindowTitle } from "../src/page-title.ts";

const windowTitle = "リポジトリ権限の整理｜対応管理 | SmartHR(全社導入環境)";

describe("pageTitleFromWindowTitle", () => {
  it("drops the trailing workspace name and keeps a full-width pipe in the page title", () => {
    assert.equal(pageTitleFromWindowTitle(windowTitle, false), "リポジトリ権限の整理｜対応管理");
  });

  it("keeps the workspace name when the preference is on", () => {
    assert.equal(pageTitleFromWindowTitle(windowTitle, true), windowTitle);
  });

  it("leaves a title with no workspace suffix unchanged", () => {
    assert.equal(pageTitleFromWindowTitle("My Project Documentation", false), "My Project Documentation");
  });

  it("keeps a full-width pipe that is not followed by a workspace suffix", () => {
    assert.equal(pageTitleFromWindowTitle("整理｜対応管理", false), "整理｜対応管理");
  });

  it("removes only the last workspace segment when the page title contains pipes", () => {
    assert.equal(pageTitleFromWindowTitle("Design | Review | Acme", false), "Design | Review");
  });

  it("does not treat a pipe without surrounding spaces as the workspace separator", () => {
    assert.equal(pageTitleFromWindowTitle("Foo|Bar | Workspace", false), "Foo|Bar");
  });

  it("keeps the original title when the separator has no page title before it", () => {
    assert.equal(pageTitleFromWindowTitle(" | Workspace", false), "| Workspace");
  });

  it("trims surrounding whitespace before looking for the suffix", () => {
    assert.equal(pageTitleFromWindowTitle("  Page title | Workspace  ", false), "Page title");
  });
});

describe("markdownLinkTitle", () => {
  it("escapes square brackets in the page title after the workspace suffix is removed", () => {
    assert.equal(markdownLinkTitle("Notes [draft] | Workspace [env]", false), "Notes \\[draft\\]");
  });

  it("escapes brackets in the workspace name when that name is included", () => {
    assert.equal(markdownLinkTitle("Notes | Workspace [env]", true), "Notes | Workspace \\[env\\]");
  });

  it("uses a fallback when the window title is empty", () => {
    assert.equal(markdownLinkTitle("   ", false), "Notion Page");
    assert.equal(markdownLinkTitle("", true), "Notion Page");
  });
});
