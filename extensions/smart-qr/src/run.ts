import { closeMainWindow, environment, showHUD } from "@raycast/api";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { chmodSync, statSync } from "node:fs";
import decode from "./decode.mjs";

function native(mode: string, input = ""): Promise<Buffer> {
  const binary = join(environment.assetsPath, "scanner");
  if (!(statSync(binary).mode & 0o100)) chmodSync(binary, 0o755);
  return new Promise((resolve, reject) => {
    const child = execFile(
      binary,
      [mode],
      { encoding: "buffer", maxBuffer: 144_000_016 },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
    child.stdin?.on("error", reject);
    child.stdin?.end(input);
  });
}

export async function run(mode: string) {
  try {
    await closeMainWindow();
    if (mode !== "clipboard")
      await new Promise((resolve) => setTimeout(resolve, 200));
    const image = await native(mode);
    if (!image.length) return;
    if (image.length < 16 || image.readUInt32LE(0) > 6000) {
      await showHUD(image.toString().trim());
      return;
    }
    const values = decode(image);
    const feedback = await native("copy", JSON.stringify(values));
    if (feedback.length) await showHUD(feedback.toString().trim());
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Smart QR failed");
    await showHUD("掃描失敗，請重新建置 Smart QR 或檢查截圖權限");
  }
}
