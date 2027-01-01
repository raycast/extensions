import { runShotbolt } from "./shotbolt";

export default async function Command() {
  await runShotbolt("all-in-one");
}
