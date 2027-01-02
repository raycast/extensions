import { Clipboard, closeMainWindow, showHUD } from "@raycast/api";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capture, chooseResult } from "swift:../swift";
import decode from "./decode.mjs";

function sensitiveLabel(value: string) {
  if (/^wifi:/i.test(value.trimStart())) return "Wi-Fi settings";
  if (/^otpauth(-migration)?:/i.test(value.trimStart()))
    return "authenticator settings";
}

function preview(value: string) {
  const label = sensitiveLabel(value);
  if (label) return label;
  const line = Array.from(value.trim().replace(/\s+/g, " "));
  return (
    line.slice(0, 40).join("") + (line.length > 40 ? "…" : "") || "blank text"
  );
}

async function scan(mode: string) {
  const directory = await mkdtemp(join(tmpdir(), "smart-qr-"));
  try {
    const status = await capture(mode, directory);
    if (status !== "ok") {
      if (status) await showHUD(status);
      return;
    }
    return decode(await readFile(join(directory, "frame")));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function run(mode: string) {
  try {
    await closeMainWindow();
    if (mode !== "clipboard")
      await new Promise((resolve) => setTimeout(resolve, 200));
    const values = await scan(mode);
    if (!values) return;
    if (!values.length)
      return await showHUD(
        "No QR code found. Try selecting the code with its border.",
      );
    const index =
      values.length === 1 ? 0 : await chooseResult(values.map(preview));
    if (index < 0) return;
    await Clipboard.copy(values[index], {
      concealed: Boolean(sensitiveLabel(values[index])),
    });
    await showHUD("Copied " + preview(values[index]));
  } catch {
    await showHUD("Could not scan or copy the QR code");
  }
}
