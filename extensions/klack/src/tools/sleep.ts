import { klack } from "../lib/klack";

export async function confirmation() {
  return { message: "Put Klack to sleep?" };
}

export default async function tool(): Promise<string> {
  if (await klack.isSleeping()) {
    return "Klack was already asleep.";
  }

  await klack.sleep();

  return "Klack put to sleep.";
}
