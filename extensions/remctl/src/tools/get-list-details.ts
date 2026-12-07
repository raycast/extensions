import { listTarget } from "../lib/argv";
import { read } from "../lib/tools";

type Input = {
  /** List name. Use this or listId. */
  list?: string;
  /** Numeric list id. */
  listId?: number;
};

/** Read one list's section ids (for sectionId) and the people it's shared with (for assign). */
export default async function tool(input: Input) {
  return read(listTarget("list-info", input));
}
