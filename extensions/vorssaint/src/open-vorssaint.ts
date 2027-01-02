import { showFailure } from "./lib/feedback";
import { openVorssaint } from "./lib/setup";

export default async function main() {
  try {
    await openVorssaint();
  } catch (error) {
    await showFailure("Could Not Open Vorssaint", error);
  }
}
