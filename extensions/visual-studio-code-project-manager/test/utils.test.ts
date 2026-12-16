import * as assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  buildRemoteLaunchCommand,
  expandProjectPath,
  filterAndSortProjects,
  filterProjectsByTag,
  getDefaultStoragePath,
  getEditorAppNameShort,
  getProjectEntries,
  getProjectsGroupedByTag,
  getProjectsLocationPath,
  getProjectTags,
  getVSCodeCLIPath,
  isAppInstalled,
  isGitRepo,
  isRemoteProject,
  isWindowsTerminalApp,
} from "../src/utils";

test("extracts short editor name across macOS and Windows variants", () => {
  assert.equal(
    getEditorAppNameShort({ name: "Visual Studio Code", path: "/Applications/Visual Studio Code.app" }),
    "Code",
  );
  assert.equal(
    getEditorAppNameShort({
      name: "Visual Studio Code - Insiders",
      path: "C:\\Users\\user\\AppData\\Local\\Programs\\Microsoft VS Code Insiders\\Code - Insiders.exe",
    }),
    "Code - Insiders",
  );
  assert.equal(getEditorAppNameShort({ name: "VSCodium", path: "C:\\Program Files\\VSCodium\\VSCodium.exe" }), "VSCodium");
  assert.equal(getEditorAppNameShort({ name: "Cursor", path: "C:\\Users\\user\\AppData\\Local\\Programs\\cursor\\Cursor.exe" }), "Cursor");
  assert.equal(getEditorAppNameShort({ name: "", path: "C:\\Program Files\\Microsoft VS Code\\Code.exe" }), "Code");
});

test("builds default storage path on Windows and macOS", () => {
  assert.equal(
    getDefaultStoragePath(
      { name: "Visual Studio Code", path: "C:\\Program Files\\Microsoft VS Code\\Code.exe" },
      "win32",
      "C:\\Users\\alice",
      "C:\\Users\\alice\\AppData\\Roaming",
    ),
    "C:\\Users\\alice\\AppData\\Roaming\\Code\\User\\globalStorage\\alefragnani.project-manager",
  );
  assert.equal(
    getDefaultStoragePath(
      { name: "Cursor", path: "C:\\Users\\alice\\AppData\\Local\\Programs\\cursor\\Cursor.exe" },
      "win32",
      "C:\\Users\\alice",
      "",
    ),
    "C:\\Users\\alice\\AppData\\Roaming\\Cursor\\User\\globalStorage\\alefragnani.project-manager",
  );
  assert.equal(
    getDefaultStoragePath(
      { name: "Visual Studio Code", path: "/Applications/Visual Studio Code.app" },
      "darwin",
      "/Users/alice",
    ),
    "/Users/alice/Library/Application Support/Code/User/globalStorage/alefragnani.project-manager",
  );
});

test("resolves VS Code CLI path across Windows and macOS layouts", () => {
  const codeRoot = "C:\\Users\\alice\\AppData\\Local\\Programs\\Microsoft VS Code";
  assert.equal(
    getVSCodeCLIPath(
      { name: "Visual Studio Code", path: `${codeRoot}\\Code.exe` },
      "win32",
      (p) => p === `${codeRoot}\\bin\\code.cmd`,
    ),
    `${codeRoot}\\bin\\code.cmd`,
  );

  const insidersRoot = "C:\\Users\\alice\\AppData\\Local\\Programs\\Microsoft VS Code Insiders";
  assert.equal(
    getVSCodeCLIPath(
      { name: "Visual Studio Code - Insiders", path: `${insidersRoot}\\Code - Insiders.exe` },
      "win32",
      (p) => p === `${insidersRoot}\\bin\\code-insiders.cmd`,
    ),
    `${insidersRoot}\\bin\\code-insiders.cmd`,
  );

  const codiumRoot = "C:\\Program Files\\VSCodium";
  assert.equal(
    getVSCodeCLIPath(
      { name: "VSCodium", path: `${codiumRoot}\\VSCodium.exe` },
      "win32",
      (p) => p === `${codiumRoot}\\bin\\codium.cmd`,
    ),
    `${codiumRoot}\\bin\\codium.cmd`,
  );

  const cursorRoot = "C:\\Users\\alice\\AppData\\Local\\Programs\\cursor";
  assert.equal(
    getVSCodeCLIPath(
      { name: "Cursor", path: `${cursorRoot}\\Cursor.exe` },
      "win32",
      (p) => p === `${cursorRoot}\\resources\\app\\bin\\cursor.cmd`,
    ),
    `${cursorRoot}\\resources\\app\\bin\\cursor.cmd`,
  );

  assert.equal(
    getVSCodeCLIPath(
      { name: "Visual Studio Code", path: "/Applications/Visual Studio Code.app" },
      "darwin",
      () => false,
    ),
    "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code",
  );
});

test("builds remote launch command safely for Windows .cmd and POSIX binaries", () => {
  const winCmd = buildRemoteLaunchCommand(
    "C:\\Users\\alice\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd",
    "vscode-remote://ssh-remote+box/home/alice/my project",
    "win32",
  );
  assert.equal(winCmd.file, "cmd.exe");
  assert.equal(winCmd.windowsVerbatimArguments, true);
  assert.deepEqual(winCmd.args, [
    "/d",
    "/s",
    "/c",
    '""C:\\Users\\alice\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd" "--folder-uri" "vscode-remote://ssh-remote+box/home/alice/my project""',
  ]);

  const macCmd = buildRemoteLaunchCommand(
    "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code",
    "vscode-remote://ssh-remote+box/home/alice/app.code-workspace",
    "darwin",
  );
  assert.equal(macCmd.file, "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code");
  assert.deepEqual(macCmd.args, ["--file-uri", "vscode-remote://ssh-remote+box/home/alice/app.code-workspace"]);

  assert.throws(() => buildRemoteLaunchCommand("code.cmd", 'vscode-remote://bad"uri', "win32"));
});

test("expands $home and leaves remote URIs unchanged", () => {
  assert.equal(
    expandProjectPath("$home\\Documents\\Projects\\App", "C:\\Users\\alice", "win32"),
    "C:\\Users\\alice\\Documents\\Projects\\App",
  );
  assert.equal(
    expandProjectPath("$home/Documents/Projects/App", "C:\\Users\\alice", "win32"),
    "C:\\Users\\alice\\Documents\\Projects\\App",
  );
  assert.equal(expandProjectPath("$home/code/app", "/Users/alice", "darwin"), "/Users/alice/code/app");
  assert.equal(
    expandProjectPath("vscode-remote://wsl+Ubuntu/home/alice/app", "C:\\Users\\alice", "win32"),
    "vscode-remote://wsl+Ubuntu/home/alice/app",
  );
  assert.equal(isRemoteProject("vscode-remote://wsl+Ubuntu/home/alice/app"), true);
});

test("detects Windows Terminal and installed apps accurately", () => {
  const wtStore = {
    path: "C:\\Users\\alice\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe",
    windowsAppId: "Microsoft.WindowsTerminal_8wekyb3d8bbwe",
  };
  assert.equal(isWindowsTerminalApp(wtStore), true);
  assert.equal(isAppInstalled(wtStore, "win32", () => false), true);
  assert.equal(isAppInstalled({ path: "C:\\Missing\\Fork.exe" }, "win32", () => false), false);
  assert.equal(isAppInstalled({ path: "/Applications/iTerm.app" }, "darwin", () => true), true);
});

test("loads, expands, deduplicates, filters, and checks git repos from storage", () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "vscode-pm-test-"));
  try {
    const storageDir = join(tempRoot, "storage");
    mkdirSync(storageDir);
    const homeDir = "C:\\Users\\alice";

    writeFileSync(
      join(storageDir, "projects.json"),
      JSON.stringify([
        {
          name: "Saved App",
          rootPath: "$home\\Projects\\SavedApp",
          tags: ["Work", "TypeScript"],
          enabled: true,
        },
        {
          name: "Disabled App",
          rootPath: "C:\\Projects\\Disabled",
          tags: [],
          enabled: false,
        },
      ]),
    );

    writeFileSync(
      join(storageDir, "projects_cache_git.json"),
      JSON.stringify([
        { name: "Saved App Duplicate", fullPath: "c:\\users\\alice\\projects\\savedapp\\" },
        { name: "Cached Repo", fullPath: "C:\\Projects\\CachedRepo" },
      ]),
    );

    const allEntries = getProjectEntries(storageDir, { home: homeDir, platform: "win32" });
    assert.equal(allEntries.length, 3);
    assert.equal(allEntries[0].rootPath, "C:\\Users\\alice\\Projects\\SavedApp");
    assert.equal(allEntries[2].name, "Cached Repo");

    const filteredEntries = getProjectEntries(storageDir, {
      home: homeDir,
      platform: "win32",
      hideProjectsWithoutTag: true,
      hideProjectsNotEnabled: true,
    });
    assert.equal(filteredEntries.length, 1);
    assert.equal(filteredEntries[0].name, "Saved App");

    assert.deepEqual(getProjectTags(allEntries), ["TypeScript", "Work"]);
    assert.equal(filterProjectsByTag(allEntries, "Work").length, 1);
    assert.equal(getProjectsGroupedByTag(allEntries).get("[no tags]")?.length, 2);

    const ranked = filterAndSortProjects(
      [
        { id: "1", name: "my-api-client", rootPath: "C:\\1", tags: [], enabled: true },
        { id: "2", name: "api", rootPath: "C:\\2", tags: [], enabled: true },
      ],
      "api",
    );
    assert.equal(ranked[0].name, "api");

    const locFile = getProjectsLocationPath(join(storageDir, "projects.json"), storageDir);
    assert.equal(locFile.error, undefined);
    assert.equal(locFile.path, storageDir);

    const repoDir = join(tempRoot, "repo");
    mkdirSync(join(repoDir, ".git"), { recursive: true });
    writeFileSync(join(repoDir, ".git", "config"), "[core]\n\trepositoryformatversion = 0\n");
    assert.equal(isGitRepo(repoDir), true);
    assert.equal(isGitRepo("vscode-remote://ssh-remote+host/repo"), false);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
