import { changeConnection } from "./control";

export default async function Command() {
  await changeConnection("disconnect");
}
