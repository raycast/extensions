import { Color } from "@raycast/api";
import { vscodeFamilySource } from "./vscode-family";

export const vscodeSource = vscodeFamilySource({
  id: "vscode",
  icon: "vscode.png",
  label: "VS Code",
  color: Color.Blue,
  preferenceKey: "sourceVSCode",
  storageFolder: "Code",
  bundleId: "com.microsoft.VSCode",
  aliases: ["Visual Studio Code", "Code.exe"],
  urlScheme: "vscode",
});
