import { icons as lucide } from "@iconify-json/lucide";
import { Icon } from "@raycast/api";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const settings = join(homedir(), "Library/Application Support/AskBrowser/app.json");

export async function readAskState() {
  return JSON.parse(await readFile(settings, "utf8"));
}

export async function readSidebar() {
  return (await readAskState()).left_sidebar;
}

function spaceIcon(name: string) {
  const key = lucide.aliases?.[name]?.parent ?? name;
  const icon = lucide.icons[key];
  if (!icon?.body) return Icon.Circle;

  const width = icon.width ?? lucide.width;
  const height = icon.height ?? lucide.height;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${icon.body}</svg>`;
  return "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
}

export async function readAppearance() {
  const icons = new Map<number, { source: string; tintColor?: string }>();
  try {
    const left_sidebar = await readSidebar();
    for (const { id, icon, color } of left_sidebar.spaces) {
      icons.set(id, {
        source: spaceIcon(icon),
        tintColor: /^#[0-9a-f]{6}$/i.test(color) ? color : undefined,
      });
    }
  } catch {
    // Ask's private settings format can change independently of its CLI.
  }
  return icons;
}
