import { showFailureToast } from "@raycast/utils";
import { pasteLinkToTV } from "./lib/remo";

export default async function PasteLinkCommand() {
  try {
    await pasteLinkToTV();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Send Link to Remo" });
  }
}
