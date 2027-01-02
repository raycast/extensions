import { existsSync } from "node:fs";
import { join } from "node:path";
import { environment, Icon, type Image } from "@raycast/api";
import type { Target } from "./targets.ts";

/**
 * A service's logo is `assets/logos/<id>.svg`, from https://cdn.simpleicons.org/<slug>. One too dark for a dark
 * background also needs `<id>@dark.svg`, from https://cdn.simpleicons.org/<slug>/white, which Raycast picks by itself.
 */
export function targetIcon(target: Target): Image.ImageLike {
  if (typeof target === "number") return Icon.Gauge;
  if (target.id === "email") return Icon.Envelope;
  const logo = `logos/${target.id}.svg`;
  return existsSync(join(environment.assetsPath, logo)) ? logo : Icon.Paperclip;
}
