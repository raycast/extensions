import { klack } from "../lib/klack";

export default async function tool(): Promise<string> {
  if (await klack.isSleeping()) {
    return "Klack was already asleep.";
  }

  await klack.sleep();

  return "Klack put to sleep.";
}
