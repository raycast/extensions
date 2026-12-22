import { readStatus, setKeepAwake } from "./ephedrine";

export default async function Command() {
  // Not running means nothing keeps the Mac awake now, so the other way is on.
  await setKeepAwake(!(await readStatus())?.enabled);
}
