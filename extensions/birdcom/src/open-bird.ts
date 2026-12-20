import { open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export default async function OpenBird() {
  try {
    await open("https://bird.com/dashboard");
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Bird" });
  }
}
