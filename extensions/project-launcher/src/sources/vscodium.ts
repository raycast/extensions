import { Color } from "@raycast/api";
import { vscodeFamilySource } from "./vscode-family";

export const vscodiumSource = vscodeFamilySource({
  id: "vscodium",
  icon: "vscodium.png",
  label: "VSCodium",
  color: Color.Orange,
  preferenceKey: "sourceVSCodium",
  storageFolder: "VSCodium",
  bundleId: "com.vscodium",
  aliases: ["VSCodium", "VSCodium.exe"],
  urlScheme: "vscodium",
});
