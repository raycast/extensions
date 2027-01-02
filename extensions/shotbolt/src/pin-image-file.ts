import { runShotbolt } from "./shotbolt";

export default async function Command() {
  await runShotbolt("pin-image-file");
}
