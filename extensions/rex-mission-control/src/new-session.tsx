import { usePromise } from "@raycast/utils";
import { hostLabels } from "./lib/rex";
import { SessionForm } from "./session-form";

/** The New Session form, from Raycast's root search */
export default function Command() {
  // A failure shows a toast with Retry; until then the form makes sessions on this Mac
  const { data: hosts } = usePromise(hostLabels);
  return <SessionForm hosts={hosts ?? []} atRoot />;
}
