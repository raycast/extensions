import { tr } from "./locale";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { NewTask, Snapshot } from "./tasks";

export type Receipt = {
  created: string[];
  issue?: string;
  partial?: boolean;
  error?: string;
};
export type Request = { action: "snapshot"; duplicates: boolean } | { action: "create"; tasks: NewTask[] };
const jxa = `ObjC.import("Foundation");
const data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
const code = ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding));
Application("OmniFocus").evaluateJavascript(code);`;
export function script(bridge: string, req: Request) {
  const literal = JSON.stringify(JSON.stringify(req))
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return "(function(){\n" + bridge + "\nreturn JSON.stringify(omniCapture(JSON.parse(" + literal + ")));\n})()";
}
export async function runOmni<T extends Receipt | Snapshot>(dir: string, req: Request): Promise<T> {
  const code = script(await readFile(join(dir, "capture-bridge.js"), "utf8"), req);
  return new Promise((resolve, reject) => {
    // Neither the notification nor its title ever appears in the process arguments or logs.
    const proc = spawn("/usr/bin/osascript", ["-l", "JavaScript", "-e", jxa], {
      timeout: 45000,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "",
      err = "";
    proc.stdout.setEncoding("utf8").on("data", (part) => {
      out += part;
    });
    proc.stderr.setEncoding("utf8").on("data", (part) => {
      err += part;
    });
    const fail = () =>
      reject(
        Error(
          /-1743|not authorized|未获授权|不允许/.test(err)
            ? tr(
                "Allow Raycast to control OmniFocus in System Settings → Privacy & Security → Automation.",
                "请在系统设置的「隐私与安全性 → 自动化」允许 Raycast 控制 OmniFocus。",
              )
            : tr(
                "Could not reach OmniFocus. Check that OmniFocus Pro and automation permissions are available.",
                "无法与 OmniFocus 通信，请检查应用、Pro 自动化权限及任务状态。",
              ),
        ),
      );
    proc.on("error", fail);
    proc.stdin.on("error", fail);
    proc.on("close", (status) => {
      if (status !== 0) return fail();
      try {
        resolve(JSON.parse(out));
      } catch {
        fail();
      }
    });
    proc.stdin.end(code);
  });
}
