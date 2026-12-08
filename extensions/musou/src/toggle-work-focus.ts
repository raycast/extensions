import { triggerMusouURL } from "./lib/musou";

export default async function Command() {
  await triggerMusouURL("work-focus", {
    hudTitle: "Toggled Musou Work Focus",
    requiresOptIn: true,
  });
}
