import { control } from "./control";

export default async function Command() {
  await control("status");
}
