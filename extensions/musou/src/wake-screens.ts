import { triggerMusouURL } from "./lib/musou";

export default async function Command() {
  await triggerMusouURL("dismiss", {
    hudTitle: "Woke Screens from Musou",
    requiresOptIn: true,
  });
}
