import { addSelectionTo } from "./add-to-shelf";

export default async function Command() {
  await addSelectionTo("basket");
}
