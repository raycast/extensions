import { openInVitals } from "./lib/quick";

export default async function ToggleDropdown() {
  await openInVitals("vitals://dropdown", "Couldn't open Vitals' dropdown");
}
