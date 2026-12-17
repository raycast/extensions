import { triggerMusouURL } from "./lib/musou";

export default async function Command() {
  await triggerMusouURL("follow-mouse", {
    hudTitle: "Enabled Musou Follow the Mouse",
    requiresOptIn: true,
  });
}
