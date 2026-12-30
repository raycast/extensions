import { quick } from "./lib/quick";

export default async function FansAutomatic() {
  await quick(["fans", "auto"], "The fans are back on automatic", "Couldn't set the fans");
}
