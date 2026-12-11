import { blockedCount } from "./orb";
import { answer } from "./run";

export default async function Command() {
  await answer<{ blocked: number }>(blockedCount, ({ blocked }) => `${blocked} blocked on this page`);
}
