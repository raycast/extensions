import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { gone, listSpaces, notRunning, noWindow, selectSpace, selectTab, spaceRows, type Tab } from "../src/orb.ts";

const [app, scratch] = process.argv.slice(2);
if (!app || !scratch) {
  console.log("usage: engine/release/tests/on-screen.sh raycast node integrations/raycast/tests/live.ts <static -qa twin>/Orb.app <scratch dir>");
  process.exit(2);
}
let bundleId = "";
try {
  bundleId = execFileSync("plutil", ["-extract", "CFBundleIdentifier", "raw", `${app}/Contents/Info.plist`]).toString().trim();
} catch {}
if (bundleId !== "surf.orb.Orb.qa") {
  console.log(`FAIL raycast: ${app} is not a surf.orb.Orb.qa twin (bundle id "${bundleId}"); not launched`);
  process.exit(2);
}
if (!process.env.ORB_SCREEN_LOCK_MINE) {
  console.log("FAIL raycast: run under engine/release/tests/on-screen.sh; the first Apple Event raises an Automation prompt and Switch to Tab brings the twin on screen");
  process.exit(2);
}
if (execFileSync("ps", ["-axo", "comm"]).toString().split("\n").filter((c) => c.endsWith("/Contents/MacOS/Orb")).length >= 3) {
  console.log("FAIL raycast: 3 or more Orb instances are running; not launched");
  process.exit(1);
}

const tests = new URL("../../../engine/release/tests/", import.meta.url).pathname;
const name = "raycast-live";
const port = 19660;
const profile = `${scratch}/profiles/${name}`;
const cmd = `${scratch}/${name}.cmd`;
const logs = [`${scratch}/logs/${name}.log`, `${scratch}/logs/${name}.stderr`];
let ok = true;
let launched = false;
const result = (pass: boolean, text: string) => {
  console.log(`${pass ? "PASS" : "FAIL"} raycast: ${text}`);
  if (!pass) ok = false;
};
const twinPids = () => {
  try {
    return execFileSync("pgrep", ["-f", `user-data-dir=${profile}`]).toString().split("\n").filter(Boolean);
  } catch {
    return [];
  }
};
const spike = (...lines: string[]) => writeFileSync(cmd, lines.map((line) => `${line}\n`).join(""));

const titles: Record<string, string> = { "/one": "raycast-one", "/two": "raycast-two", "/three": "raycast-three", "/private": "raycast-private" };
const server = createServer((req, res) => {
  res.setHeader("content-type", "text/html");
  res.end(`<title>${titles[new URL(req.url ?? "/", "http://x").pathname] ?? "raycast-other"}</title>`);
}).listen(0, "127.0.0.1");
await once(server, "listening");
const www = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const urls = { one: `${www}/one`, two: `${www}/two?q=raycast&x=1#part` };
const privateUrl = `${www}/private`;

try {
  if (!existsSync(`${scratch}/frontwin`)) execFileSync("xcrun", ["swiftc", "-O", `${tests}frontwin.swift`, "-o", `${scratch}/frontwin`]);
  execFileSync(`${tests}launch.sh`, [app, name, String(port), scratch, `--orb-spike-cmd=${cmd}`], { stdio: "inherit" });
  launched = true;
  const devtools = (path: string, method = "GET") => fetch(`http://127.0.0.1:${port}${path}`, { method }).then((r) => r.json());
  let up = false;
  for (let i = 0; i < 150 && !up; i++) {
    up = await devtools("/json/version").then(() => true, () => false);
    if (!up) await sleep(200);
  }
  const pid = execFileSync("pgrep", ["-o", "-f", `Contents/MacOS/.*user-data-dir=${profile}`]).toString().trim();
  if (!up || !/^\d+$/.test(pid)) throw new Error(`twin not up (devtools ${up}, pid "${pid}")`);
  let driven = false;
  for (let i = 0; i < 50 && !driven; i++) {
    driven = logs.some((f) => existsSync(f) && readFileSync(f, "utf8").includes("ORB_SPIKE watching"));
    if (!driven) await sleep(200);
  }
  if (!driven) throw new Error("no ORB_SPIKE watching in the twin's log: official -qa twins ignore test switches, so run this on a static -qa twin");
  const osa = (script: string, ...args: string[]) =>
    execFileSync("osascript", ["-l", "JavaScript", "-", pid, ...args], { input: script, timeout: 120_000 }).toString().trim();
  const frontWindow = () => execFileSync(`${scratch}/frontwin`, [pid]).toString().trim();

  for (const url of Object.values(urls)) await devtools(`/json/new?${encodeURIComponent(url)}`, "PUT");
  let loaded = false;
  for (let i = 0; i < 50 && !loaded; i++) {
    const pages = (await devtools("/json/list")) as { title: string }[];
    loaded = pages.some((p) => p.title === "raycast-one") && pages.some((p) => p.title === "raycast-two");
    if (!loaded) await sleep(200);
  }
  result(loaded, "both test pages loaded in the twin");

  const tabs = (): Tab[] => {
    const listed = osa(listSpaces);
    return listed === notRunning || listed === noWindow ? [] : spaceRows(listed).flatMap((space) => space.tabs);
  };
  const frontUrl = `function run(argv) {
    const front = Application(Number(argv[0])).windows().find((w) => w.mode() === "normal");
    return front ? front.activeTab.url() : "";
  }`;
  const rows = tabs();
  const one = rows.find((r) => r.title === "raycast-one");
  const two = rows.find((r) => r.title === "raycast-two");
  result(
    !!one && !!two && one.id !== two.id && one.spaceId === two.spaceId,
    `Search Tabs lists both pages by title with their own ids in one Space: ${JSON.stringify(rows)}`,
  );
  result(
    one?.url === urls.one && two?.url === urls.two,
    `Copy URL copies each page's URL as opened, query and fragment included: ${one?.url} ${two?.url}`,
  );

  if (one && two) {
    const before = osa(frontUrl);
    const target = before === one.url ? two : one;
    const switched = osa(selectTab, target.spaceId, target.id);
    const after = osa(frontUrl);
    const front = osa(`function run(argv) { return Application(Number(argv[0])).frontmost(); }`);
    await sleep(1500);
    const pagesWindow = frontWindow();
    result(
      switched === "ok" && after === target.url,
      `Switch to Tab shows a background test tab (before ${before}, target ${target.url}, result ${switched}, after ${after})`,
    );
    result(front === "true" && !!pagesWindow, `Switch to Tab brings the hidden twin to the front with its window on screen (frontmost ${front}, front window ${pagesWindow})`);
    result(osa(selectTab, target.spaceId, "0") === gone, "Switch to Tab on a tab id that is not there answers gone");
    result(osa(selectTab, "0", target.id) === gone, "Switch to Tab on a Space id that is not there answers gone");
    result(osa(selectSpace, "0") === gone, "Switch to Space on a Space id that is not there answers gone");
    result(osa(selectSpace, target.spaceId) === "ok", "Switch to Space on the Space of the test pages answers ok");

    spike("keyx N 45 cs");
    await sleep(3000);
    const privateWindow = frontWindow();
    result(!!privateWindow && privateWindow !== pagesWindow, `Cmd-Shift-N opens a private window in front (front ${privateWindow})`);
    spike(`keyx t 17 c win=${privateWindow}`);
    await sleep(800);
    spike(`keyx ${privateUrl} 0 win=${privateWindow}`, `keyx return 36 win=${privateWindow}`);
    let open = false;
    for (let i = 0; i < 30 && !open; i++) {
      open = ((await devtools("/json/list")) as { url: string }[]).some((p) => p.url === privateUrl);
      if (!open) await sleep(500);
    }
    const raw = osa(listSpaces);
    result(
      open && !raw.includes(privateUrl) && tabs().some((r) => r.id === one.id),
      `with ${privateUrl} open in a private window (${open}), Search Tabs lists none of its tabs: ${raw}`,
    );
    const other = target === one ? two : one;
    const raised = osa(selectTab, other.spaceId, other.id);
    await sleep(1500);
    const raisedFront = frontWindow();
    result(
      raised === "ok" && osa(frontUrl) === other.url && raisedFront === pagesWindow,
      `with the private window in front, Switch to Tab shows the tab in the normal window and brings that window to the front (front ${privateWindow} then ${raisedFront}, normal window ${pagesWindow})`,
    );
  }

  process.kill(Number(pid), "SIGTERM");
  for (let i = 0; i < 100 && twinPids().includes(pid); i++) await sleep(100);
} catch (error) {
  result(false, String(error));
} finally {
  for (const p of twinPids()) {
    try {
      process.kill(Number(p), "SIGKILL");
    } catch {}
  }
  if (launched) {
    try {
      execFileSync("/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister", ["-u", app]);
    } catch {}
  }
  server.close();
}
process.exitCode = ok ? 0 : 1;
