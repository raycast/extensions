// A project's or a workspace's own look, as the Eidos MD Launcher draws it (Raycast Extension REQ1): its icon, its
// color, and its image. A project's is `icons.project` in its shared settings, with the image beside them; a workspace's is
// `look` in its file, with the image beside the file. Only what the app would draw is kept: anything else is dropped, so
// the row falls through to the next mark and never fails. Read with the lists, so it is cached with them; it is a few
// short strings, and the icon is drawn from it as the row is.
import { existsSync } from "node:fs";
import path from "node:path";

export interface Look {
  // the name the letter tile takes its letter and hue from: the project's own, before a place is added to tell two apart
  name: string;
  // `lucide:<name>` or an emoji
  icon: string | null;
  // a tone's name or #rrggbb, lowercased
  color: string | null;
  // the image file, absolute, only when it is there
  image: string | null;
}

export const TONES = ["gray", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"] as const;
export const LUCIDE_PREFIX = "lucide:";

const IMAGE_TYPES = ["png", "jpg", "jpeg", "gif", "webp", "svg"];
const PROJECT_IMAGE = /^project-image\.([a-z]+)$/;
const WORKSPACE_IMAGE = /^[^/\\]+\.workspace-image\.([a-z]+)$/;
const LUCIDE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// one emoji: pictographs, flags, and keycaps, with the joiners, variation selectors, and skin tones that bind several
// code points into one
const EMOJI_PART =
  /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200d|\ufe0f|\u20e3|[#*0-9])$/u;

function iconOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const icon = value.trim();
  if (icon.startsWith(LUCIDE_PREFIX)) return LUCIDE_NAME.test(icon.slice(LUCIDE_PREFIX.length)) ? icon : null;
  const parts = [...icon];
  if (parts.length === 0 || parts.length > 12) return null;
  if (!parts.every((part) => EMOJI_PART.test(part))) return null;
  // digits and # alone are not an emoji; only as the start of a keycap
  if (/^[#*0-9]$/.test(parts[0] ?? "") && !icon.includes("\u20e3")) return null;
  return icon;
}

function colorOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const color = value.trim();
  if ((TONES as readonly string[]).includes(color)) return color;
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : null;
}

function imageOf(value: unknown, pattern: RegExp, folder: string): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  const type = pattern.exec(name)?.[1];
  if (!type || !IMAGE_TYPES.includes(type)) return null;
  const file = path.join(folder, name);
  return existsSync(file) ? file : null;
}

function held(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// A project's look from its parsed shared settings: `icons.project` alone, never a folder's or a blueprint's.
export function projectLook(settings: unknown, root: string, name: string): Look {
  const look = held(held(held(settings).icons).project);
  const folder = path.join(root, ".eidos", "plugins", "eidosmd");
  return {
    name,
    icon: iconOf(look.icon),
    color: colorOf(look.color),
    image: imageOf(look.image, PROJECT_IMAGE, folder),
  };
}

// A workspace's look from its parsed file.
export function workspaceLook(raw: unknown, file: string, name: string): Look {
  const look = held(held(raw).look);
  const folder = path.dirname(file);
  return {
    name,
    icon: iconOf(look.icon),
    color: colorOf(look.color),
    image: imageOf(look.image, WORKSPACE_IMAGE, folder),
  };
}
