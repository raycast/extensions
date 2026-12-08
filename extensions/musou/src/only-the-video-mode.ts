import { triggerMusouURL } from "./lib/musou";

export default async function Command() {
  await triggerMusouURL("only-video", {
    hudTitle: "Enabled Musou Video Mode",
    requiresOptIn: true,
  });
}
