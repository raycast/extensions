import { readApi } from "../connections";
import { brief } from "../lib/brief";

export default async function tool() {
  const { picks, note } = await readApi().today();
  return { note, articles: picks.map(brief) };
}
