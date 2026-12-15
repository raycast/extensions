import { triggerMusouURL } from "./lib/musou";

export default async function Command() {
  await triggerMusouURL("blackout", {
    hudTitle: "Blacking Out Screens with Musou",
    requiresOptIn: true,
  });
}
