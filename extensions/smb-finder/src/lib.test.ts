import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ALL_SOURCES,
  apiErrorMessage,
  appleScriptString,
  displayUrl,
  excludeTargets,
  fileSmbUrl,
  fileType,
  formatSize,
  localPathFor,
  parseSmbMounts,
  preferencesIssue,
  setupMarkdown,
  shareUrl,
  networkErrorMessage,
  parentDir,
  searchUrl,
  tokenProblem,
} from "./lib.ts";

test("searchUrl encodes the query and adds the source filter", () => {
  assert.equal(
    searchUrl("http://nas.local:8787/", " 葬送のフリーレン s01e05 ", ALL_SOURCES),
    "http://nas.local:8787/api/v1/search?q=%E8%91%AC%E9%80%81%E3%81%AE%E3%83%95%E3%83%AA%E3%83%BC%E3%83%AC%E3%83%B3+s01e05&limit=50",
  );
  assert.equal(
    searchUrl("http://h:1", "a&b", "source:archive"),
    "http://h:1/api/v1/search?q=a%26b&limit=50&source=archive",
  );
  assert.equal(searchUrl("http://h:1", "x", "kind:document"), "http://h:1/api/v1/search?q=x&limit=50&kind=document");
  assert.equal(searchUrl("http://h:1", "x", "hdd"), "http://h:1/api/v1/search?q=x&limit=50"); // old stored value
});

test("apiErrorMessage names the preference to fix", () => {
  assert.match(apiErrorMessage(401, { error: { code: "unauthorized" } }), /rejected the API Token/);
  assert.equal(
    apiErrorMessage(503, { error: { message: "Meilisearch rejected MEILI_SEARCH_KEY" } }),
    "Meilisearch rejected MEILI_SEARCH_KEY (HTTP 503)",
  );
  assert.equal(apiErrorMessage(502, "<html>"), "HTTP 502 from the smb-finder API");
  assert.match(
    networkErrorMessage("http://h:1/", new Error("ECONNREFUSED")),
    /http:\/\/h:1: check the API URL preference \(ECONNREFUSED\)/,
  );
});

test("parentDir and formatSize", () => {
  assert.equal(parentDir("TV/Show/ep.mkv"), "TV/Show");
  assert.equal(parentDir("ep.mkv"), "");
  assert.equal(formatSize(512), "512 B");
  assert.equal(formatSize(1536), "1.5 KB");
  assert.equal(formatSize(1468006400), "1.4 GB");
  assert.equal(formatSize(734003200), "700 MB");
});

test("appleScriptString escapes quotes and backslashes", () => {
  assert.equal(appleScriptString('smb://nas/a "b"\\c'), '"smb://nas/a \\"b\\"\\\\c"');
});

test("displayUrl hides credentials", () => {
  assert.equal(displayUrl("smb://user:pw@backup-nas/archive"), "smb://backup-nas/archive");
  assert.equal(displayUrl("smb://nas/media"), "smb://nas/media");
});

test("tokenProblem catches a wrong paste before it reaches fetch", () => {
  assert.equal(tokenProblem(" abc+/=XYZ09 "), null);
  assert.match(tokenProblem("")!, /empty/);
  assert.match(tokenProblem("有话好好说")!, /paste SMB_FINDER_API_TOKEN/);
  assert.match(tokenProblem("two words")!, /isn't the token/);
});

test("preferencesIssue explains what to fill in", () => {
  assert.equal(preferencesIssue("", "")?.title, "Not connected yet");
  assert.equal(preferencesIssue("", "token123")?.title, "API URL is empty");
  assert.equal(preferencesIssue("nas.local:8787", "token123")?.title, "API URL isn't a web address");
  assert.equal(preferencesIssue("http://nas.local:8787", "")?.title, "API Token needs fixing");
  assert.equal(preferencesIssue("http://nas.local:8787", "有话")?.title, "API Token needs fixing");
  assert.equal(preferencesIssue(" http://nas.local:8787 ", "abc+/="), null);
  assert.match(setupMarkdown({ title: "T", detail: "D" }), /> \*\*T\*\*\n> D/);
});

const MOUNT_OUTPUT = [
  "/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)",
  "//user@nas/media on /Volumes/media (smbfs, nodev, nosuid, mounted by user)",
  "//GUEST:@NAS._smb._tcp.local/My%20Videos on /Volumes/My Videos-1 (smbfs, nodev, nosuid, mounted by user)",
  "map auto_home on /System/Volumes/Data/home (autofs, automounted, nobrowse)",
].join("\n");

test("parseSmbMounts reads smbfs lines only", () => {
  assert.deepEqual(parseSmbMounts(MOUNT_OUTPUT), [
    { host: "nas", share: "media", mountPoint: "/Volumes/media" },
    { host: "NAS._smb._tcp.local", share: "My Videos", mountPoint: "/Volumes/My Videos-1" },
  ]);
});

test("localPathFor finds the real mount point, whatever the host spelling", () => {
  const mounts = parseSmbMounts(MOUNT_OUTPUT);
  assert.equal(localPathFor(mounts, "smb://nas/media", "TV/a b.mkv"), "/Volumes/media/TV/a b.mkv");
  assert.equal(
    localPathFor(mounts, "smb://nas.local/My%20Videos/anime", "x.mkv"),
    "/Volumes/My Videos-1/anime/x.mkv", // "-1": a second volume with the same name
  );
  assert.equal(localPathFor(mounts, "smb://backup-nas/archive", "x.mkv"), null); // not mounted
  assert.equal(localPathFor(mounts, "not a url", "x.mkv"), null);
});

test("fileType", () => {
  assert.equal(fileType("Calibre Library/A/B (1)/B - A.azw3"), "AZW3");
  assert.equal(fileType("TV/x.y.S01E01.mkv"), "MKV");
  assert.equal(fileType("dir.d/README"), "");
});

test("excludeTargets offers the file and every folder above it", () => {
  assert.deepEqual(excludeTargets("Projects/vendor-sdk/docs/a.doc"), [
    { title: "This File", path: "Projects/vendor-sdk/docs/a.doc" },
    { title: "docs/", path: "Projects/vendor-sdk/docs" },
    { title: "vendor-sdk/", path: "Projects/vendor-sdk" },
    { title: "Projects/", path: "Projects" },
  ]);
  assert.deepEqual(excludeTargets("a.doc"), [{ title: "This File", path: "a.doc" }]);
});

test("shareUrl falls back to the API host and the source name", () => {
  const configured = { name: "media", smbUrl: "smb://nas/media", mountRoot: null };
  assert.equal(shareUrl("media", configured, "http://10.0.0.5:8787"), "smb://nas/media");
  assert.equal(
    shareUrl("video", { name: "video", smbUrl: null, mountRoot: null }, "http://nas.local:8787/"),
    "smb://nas.local/video",
  );
  assert.equal(shareUrl("video", undefined, "not a url"), null);
  assert.equal(fileSmbUrl("smb://nas.local/video/", "TV/a b#1.mkv"), "smb://nas.local/video/TV/a%20b%231.mkv");
});

test("a localhost share URL matches the share mounted from any host (server in Docker on this Mac)", () => {
  const mounts = parseSmbMounts(MOUNT_OUTPUT);
  assert.equal(localPathFor(mounts, "smb://localhost/media", "a.mkv"), "/Volumes/media/a.mkv");
  assert.equal(localPathFor(mounts, "smb://localhost/archive", "a.mkv"), null);
});
