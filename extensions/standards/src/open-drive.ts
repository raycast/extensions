import { openAndClose } from "./lib";

export default async function Command() {
  await openAndClose("/~/drives");
}
