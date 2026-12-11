import { triggerMusouURL } from "./lib/musou";

export default async function Command() {
  await triggerMusouURL("settings", {
    hudTitle: "Opened Musou Settings",
    requiresOptIn: false,
    foreground: true,
  });
}
