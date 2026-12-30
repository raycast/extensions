import { triggerMusouURL } from "./lib/musou";

export default async function Command() {
  await triggerMusouURL("pin", {
    hudTitle: "Toggled Pin on Active Window",
    requiresOptIn: true,
  });
}
