import { Color } from "@raycast/api";
import { vscodeFamilySource } from "./vscode-family";

export const cursorSource = vscodeFamilySource({
  id: "cursor",
  icon: "cursor.png",
  label: "Cursor",
  color: Color.Purple,
  preferenceKey: "sourceCursor",
  storageFolder: "Cursor",
  bundleId: "com.todesktop.230313mzl4w4u92",
  aliases: ["Cursor", "Cursor.exe"],
  urlScheme: "cursor",
});
