import { runFile } from "../shell/run";
import { which } from "../shell/which";
import type { Capabilities, ToolName } from "./types";

const BUILT_IN: Partial<Record<ToolName, string>> = {
  sips: "/usr/bin/sips",
  textutil: "/usr/bin/textutil",
  afconvert: "/usr/bin/afconvert",
  avconvert: "/usr/bin/avconvert",
  osascript: "/usr/bin/osascript",
};
const OPTIONAL: ToolName[] = ["ffmpeg", "ffprobe", "cwebp", "dwebp", "gs"];

const ALIASES: Record<string, string[]> = { jpeg: ["jpg", "jpe"], tiff: ["tif"], heic: ["heif"], jp2: ["j2k"] };

/** Parses `sips --formats`: "public.png   png   Writable". */
export function parseSipsFormats(output: string): { read: Set<string>; write: Set<string> } {
  const read = new Set<string>();
  const write = new Set<string>();
  for (const line of output.split("\n")) {
    const match = /^\s*\S+\s+(\S+)\s*(Writable)?\s*$/.exec(line);
    if (!match || match[1] === "--" || !/^[a-z0-9]+$/i.test(match[1])) {
      continue;
    }
    const ext = match[1].toLowerCase();
    for (const e of [ext, ...(ALIASES[ext] ?? [])]) {
      read.add(e);
      if (match[2]) {
        write.add(e);
      }
    }
  }
  return { read, write };
}

export async function probeCapabilities(searchPaths: string[]): Promise<Capabilities> {
  const tools: Capabilities["tools"] = {};
  for (const [name, path] of Object.entries(BUILT_IN) as [ToolName, string][]) {
    if (await which(path.split("/").pop() as string, ["/usr/bin"])) {
      tools[name] = path;
    }
  }
  for (const name of OPTIONAL) {
    const path = await which(name, searchPaths);
    if (path) {
      tools[name] = path;
    }
  }
  let formats = { read: new Set<string>(), write: new Set<string>() };
  if (tools.sips) {
    try {
      formats = parseSipsFormats((await runFile(tools.sips, ["--formats"], { timeoutMs: 10_000 })).stdout);
    } catch {
      // sips unavailable; image conversions are simply not offered
    }
  }
  return { sipsRead: formats.read, sipsWrite: formats.write, tools };
}
