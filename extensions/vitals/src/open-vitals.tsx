import { openInVitals } from "./lib/quick";

export default async function OpenVitals() {
  await openInVitals("vitals://open", "Couldn't open Vitals");
}
