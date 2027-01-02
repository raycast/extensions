import { Color } from "@raycast/api";
import { vscodeFamilySource } from "./vscode-family";

export const windsurfSource = vscodeFamilySource({
  id: "windsurf",
  icon: "windsurf.png",
  label: "Windsurf",
  color: Color.Green,
  preferenceKey: "sourceWindsurf",
  storageFolder: "Windsurf",
  bundleId: "com.exafunction.windsurf",
  aliases: ["Windsurf", "Windsurf.exe"],
  urlScheme: "windsurf",
});
