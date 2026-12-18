import { pasteLatest } from "./paste-latest";

export default async function Command() {
  await pasteLatest("photos", "photo");
}
