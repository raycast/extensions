import * as fs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { parseVsRecent, readVsRecent, defaultVsSettingsRoot } from "../src/core/vs/recent";
import {
  defaultVsWherePath,
  findInstallations,
  parseVsWhere,
  preferredInstallation,
  vsLabel,
} from "../src/core/vs/vswhere";
import { TempDir } from "./helpers/temp";

const VSWHERE_JSON = String.raw`[
  {
    "instanceId": "aaaa1111",
    "installationName": "VisualStudio/17.14.0",
    "installationPath": "C:\\Program Files\\Microsoft Visual Studio\\2022\\Enterprise",
    "installationVersion": "17.14.36000.1",
    "productPath": "C:\\Program Files\\Microsoft Visual Studio\\2022\\Enterprise\\Common7\\IDE\\devenv.exe",
    "isPrerelease": false,
    "isLaunchable": true,
    "displayName": "Visual Studio Enterprise 2022",
    "catalog": { "productLineVersion": "2022" }
  },
  {
    "instanceId": "3d2f3dfe",
    "installationPath": "C:\\Program Files\\Microsoft Visual Studio\\18\\Professional",
    "installationVersion": "18.8.12105.206",
    "productPath": "C:\\Program Files\\Microsoft Visual Studio\\18\\Professional\\Common7\\IDE\\devenv.exe",
    "isPrerelease": false,
    "displayName": "Visual Studio Professional 2026"
  },
  {
    "instanceId": "bbbb2222",
    "installationPath": "C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools",
    "installationVersion": "17.14.36000.1",
    "productPath": "C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\Common7\\Tools\\LaunchDevCmd.bat",
    "displayName": "Visual Studio Build Tools 2022"
  },
  {
    "instanceId": "cccc3333",
    "installationPath": "C:\\Program Files\\Microsoft Visual Studio\\18\\Insiders",
    "installationVersion": "18.9.1.0",
    "productPath": "C:\\Program Files\\Microsoft Visual Studio\\18\\Insiders\\Common7\\IDE\\devenv.exe",
    "isPrerelease": true,
    "isLaunchable": false,
    "displayName": "Visual Studio Enterprise 2026 Insiders"
  }
]`;

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const settingsXml = (json: string) => `<?xml version="1.0" encoding="utf-8"?>
<content>
  <indexing>
    <collection name="Something.Else"><value name="value">ignored</value></collection>
    <collection name="CodeContainers.Offline">
      <value name="value">${escapeXml(json)}</value>
    </collection>
  </indexing>
</content>`;

const temps: TempDir[] = [];
afterEach(() => temps.splice(0).forEach((t) => t.dispose()));

describe("vswhere", () => {
  it("keeps launchable IDEs, newest first", () => {
    const installs = parseVsWhere(VSWHERE_JSON);

    expect(installs.map((vs) => vs.instanceId)).toEqual(["3d2f3dfe", "aaaa1111"]);
    expect(installs[0].version).toBe("18.8.12105.206");
    expect(installs[0].devenvPath).toMatch(/Common7\\IDE\\devenv\.exe$/);
    expect(vsLabel(installs[0])).toBe("Visual Studio Professional 2026 (18.8)");
  });

  it("tolerates garbage", () => {
    expect(parseVsWhere("not json")).toEqual([]);
    expect(parseVsWhere("[]")).toEqual([]);
    expect(parseVsWhere('{"a":1}')).toEqual([]);
  });

  it("picks the preferred installation by instanceId or major version, else the newest", () => {
    const installs = parseVsWhere(VSWHERE_JSON);

    expect(preferredInstallation(installs, "aaaa1111")?.instanceId).toBe("aaaa1111");
    expect(preferredInstallation(installs, "17")?.instanceId).toBe("aaaa1111");
    expect(preferredInstallation(installs, "newest")?.instanceId).toBe("3d2f3dfe");
    expect(preferredInstallation(installs, "unknown")?.instanceId).toBe("3d2f3dfe");
    expect(preferredInstallation([], "newest")).toBeUndefined();
  });

  it.runIf(process.platform === "win32" && fs.existsSync(defaultVsWherePath()))(
    "runs against the real installer",
    async () => {
      const installs = await findInstallations();
      expect(installs.every((vs) => fs.existsSync(vs.devenvPath))).toBe(true);
    },
  );
});

describe("Visual Studio recent list", () => {
  it("keeps solution files only", () => {
    const xml = settingsXml(String.raw`[
      {"Key":"D:\\src\\App\\App.sln","Value":{"LocalProperties":{"FullPath":"D:\\src\\App\\App.sln","Type":0,"SourceControl":null},"Remote":null,"IsFavorite":true,"LastAccessed":"2026-11-27T09:42:03.030626+00:00","IsLocal":true}},
      {"Key":"D:\\src\\New\\New.slnx","Value":{"LocalProperties":{"FullPath":"D:\\src\\New\\New.slnx","Type":0},"LastAccessed":"2026-11-20T08:00:00+00:00"}},
      {"Key":"D:\\src\\Proj\\Proj.csproj","Value":{"LocalProperties":{"FullPath":"D:\\src\\Proj\\Proj.csproj","Type":0},"LastAccessed":"2026-11-20T08:00:00+00:00"}},
      {"Key":"D:\\src\\Folder","Value":{"LocalProperties":{"FullPath":"D:\\src\\Folder","Type":1},"LastAccessed":"2026-11-20T08:00:00+00:00"}}
    ]`);

    const items = parseVsRecent(xml);

    expect(items.map((i) => i.path)).toEqual(["D:\\src\\App\\App.sln", "D:\\src\\New\\New.slnx"]);
    expect(items[0].isFavorite).toBe(true);
    expect(Math.abs(items[0].lastAccessedMs - Date.UTC(2026, 10, 27, 9, 42, 3))).toBeLessThan(1000);
  });

  it("is empty without the collection", () => {
    expect(parseVsRecent("<content></content>")).toEqual([]);
    expect(parseVsRecent("not xml")).toEqual([]);
  });

  it.runIf(process.platform === "win32")("merges instances and drops missing files", () => {
    const temp = new TempDir();
    temps.push(temp);
    const exists = temp.file("repos/Exists.sln");
    const missing = temp.combine("repos/Missing.sln");
    const entry = (p: string, when: string) =>
      JSON.stringify({ Key: p, Value: { LocalProperties: { FullPath: p, Type: 0 }, LastAccessed: when } });
    temp.file(
      "vs/18.0_3d2f3dfe/ApplicationPrivateSettings.xml",
      settingsXml(`[${entry(exists, "2026-11-01T00:00:00Z")},${entry(missing, "2026-11-02T00:00:00Z")}]`),
    );
    temp.file(
      "vs/17.0_aaaa1111/ApplicationPrivateSettings.xml",
      settingsXml(`[${entry(exists, "2026-11-05T00:00:00Z")}]`),
    );
    temp.file(
      "vs/SettingsBackup_3d2f3dfe/ApplicationPrivateSettings.xml",
      settingsXml(`[${entry(missing, "2026-11-09T00:00:00Z")}]`),
    );

    const items = readVsRecent(temp.combine("vs"));

    expect(items).toEqual([{ path: exists, lastAccessedMs: Date.UTC(2026, 10, 5), isFavorite: false }]);
  });

  it.runIf(process.platform === "win32" && fs.existsSync(defaultVsSettingsRoot()))("reads the real settings", () => {
    const items = readVsRecent();
    expect(items.every((i) => fs.existsSync(i.path) && /\.slnx?$/i.test(i.path))).toBe(true);
    expect(items.map((i) => i.lastAccessedMs)).toEqual([...items.map((i) => i.lastAccessedMs)].sort((a, b) => b - a));
  });
});
