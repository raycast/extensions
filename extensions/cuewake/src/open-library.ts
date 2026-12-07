import { sendToCuewake } from "./link";

export default async function Command() {
  await sendToCuewake("library");
}
