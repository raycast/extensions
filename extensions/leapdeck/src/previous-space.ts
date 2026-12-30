import { open } from "./links";

export default async function Command() {
  await open("leapdeck://previous");
}
