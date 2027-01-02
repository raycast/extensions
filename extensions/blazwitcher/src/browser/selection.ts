import type { BrowserSelection } from "../types";
import { isProfileId } from "./profiles";
import { browserIds } from "./registry";

// 历史安装未保存选择时才沿用默认 Chrome。损坏的设置不能扩大读取范围。
export function readBrowserSelection(
  raw?: string,
): BrowserSelection | undefined {
  if (raw === undefined) return undefined;
  const value: unknown = JSON.parse(raw);
  const selection: BrowserSelection = {};
  if (value && typeof value === "object") {
    for (const id of browserIds) {
      if (!(id in value)) continue;
      const choice = (value as Record<string, unknown>)[id];
      if (choice === "recent" || choice === "all") selection[id] = choice;
      else if (
        Array.isArray(choice) &&
        choice.length &&
        choice.every((item) => typeof item === "string" && isProfileId(item))
      )
        selection[id] = [...new Set(choice)];
      else
        throw new Error(
          "Choose at least one profile for each enabled browser.",
        );
    }
  }
  if (!Object.keys(selection).length)
    throw new Error("Choose at least one browser.");
  return selection;
}
