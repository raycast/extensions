import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const maxImage = 20 * 1024 * 1024;
const maxFrame = 2 * 1024 * 1024;

function imageType(data: Buffer) {
  if (data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "png";
  if (data.subarray(0, 3).toString("hex") === "ffd8ff") return "jpeg";
  if (/^GIF8[79]a/.test(data.toString("ascii", 0, 6))) return "gif";
  if (data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (/^ftypavi[fs]$/.test(data.toString("ascii", 4, 12))) return "avif";
}

function inside(root: string, path: string) {
  const part = relative(root, path);
  return !!part && !isAbsolute(part) && !part.startsWith("../") && part !== "..";
}

// Only the selected thread can provide executable fragments. A path in prose cannot opt another file in.
export function chatMedia(id: string, cwd?: string) {
  let remaining = 80 * 1024 * 1024;
  const home = homedir();
  const codex = join(home, ".codex");

  async function local(input: string, frame: boolean, attachment: boolean) {
    if (!input || input.includes("\0") || /^(?!file:)[a-z][a-z\d+.-]*:/i.test(input)) return;
    const raw = input.startsWith("file:") ? fileURLToPath(input) : attachment ? input : decodeURIComponent(input);
    if (!isAbsolute(raw) && (!cwd || !isAbsolute(cwd))) return;
    const path = resolve(cwd || "/", raw);
    const parts = relative(codex, path).split("/");
    const visual =
      parts.length === 6 &&
      parts[0] === "visualizations" &&
      /^\d{4}\/\d\d\/\d\d$/.test(parts.slice(1, 4).join("/")) &&
      parts[4] === id;
    const generated = parts.length === 3 && parts[0] === "generated_images" && parts[1] === id;
    if (frame) {
      if (!visual || !/^[a-z0-9][a-z0-9._-]*\.html$/i.test(parts[5])) return;
    } else {
      if (!/\.(?:png|jpe?g|gif|webp|avif)$/i.test(path)) return;
      const project = cwd && isAbsolute(cwd) && cwd !== "/" && cwd !== home && inside(cwd, path);
      if (!visual && !generated && !attachment && !project) return;
    }
    const checked = visual || generated ? parts : path.split("/");
    if (checked.some((part) => /^(?:\.|id_|credentials?\b|secrets?\b|auth\b)/i.test(part))) return;
    // macOS may alias /var or /tmp to /private. Do not follow other symlinks.
    const expected = path.replace(/^\/(var|tmp)\//, "/private/$1/");
    if ((await realpath(path)) !== expected) return;
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      const limit = Math.min(remaining, frame ? maxFrame : maxImage);
      if (!stat.isFile() || !stat.size || stat.size > limit) return;
      const data = await file.readFile();
      if (data.length !== stat.size) return;
      return data;
    } finally {
      await file.close();
    }
  }

  return {
    async image(source: string, attachment = false) {
      const inline = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.exec(source);
      if (source.length > maxImage * 1.4) return;
      const data = inline
        ? Buffer.from(source.slice(inline[0].length), "base64")
        : await local(source, false, attachment).catch(() => undefined);
      if (!data || data.length > maxImage || data.length > remaining) return;
      const type = imageType(data);
      if (!type) return;
      remaining -= data.length;
      return { type, data };
    },
    async visualization(json: string) {
      try {
        const { path, title } = JSON.parse(json);
        if (typeof path !== "string") return;
        const data = await local(path, true, false);
        if (!data) return;
        remaining -= data.length;
        return {
          fragment: data.toString("utf8"),
          title: typeof title === "string" && title.trim() ? title : "Interactive visualization",
        };
      } catch {
        // A missing file or malformed reference should not prevent exporting the remaining messages.
        return;
      }
    },
  };
}
