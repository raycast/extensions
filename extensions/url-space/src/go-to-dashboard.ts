import { open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export default async function Command() {
  try {
    await open("https://my.url.space");
  } catch (error) {
    await showFailureToast(error, { title: "Could not open dashboard" });
  }
}
