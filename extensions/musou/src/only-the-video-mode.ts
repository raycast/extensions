import { triggerMusouURL } from "./lib/musou";

export default async function Command() {
  await triggerMusouURL("only-video", {
    hudTitle: "Switched Musou to Only the Video",
    requiresOptIn: true,
  });
}
