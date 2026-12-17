import { usePromise } from "@raycast/utils";
import { hostLabels } from "./lib/rex";
import { showError } from "./lib/setup";
import { SessionForm } from "./session-form";

/** The New Session form, from Raycast's root search */
export default function Command() {
  // Until the hosts load, or if they can't, the form makes sessions on this Mac
  const {
    data: hosts,
    isLoading,
    revalidate,
  } = usePromise(hostLabels, [], {
    onError: (error) => showError(error, "Couldn't List Remote Hosts", retry),
  });
  function retry(): void {
    revalidate();
  }
  return <SessionForm hosts={hosts ?? []} atRoot loadingHosts={isLoading} />;
}
