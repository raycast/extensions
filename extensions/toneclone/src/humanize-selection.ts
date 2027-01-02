import { runOnSelection } from "./utils/selection-action";

export default async function Command() {
  await runOnSelection("humanize");
}
