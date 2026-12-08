import { open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { findYap, showYapMissing } from "./yap";

export default async function Command() {
  try {
    const yap = await findYap();
    if (!yap) return showYapMissing("Yap is not installed on this Mac");
    await open(yap.path);
    await showHUD("Opened Yap");
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Yap" });
  }
}
