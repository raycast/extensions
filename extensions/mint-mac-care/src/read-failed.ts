// A read's failure in the extension's own words, not Raycast's "Failed to fetch latest data" (@raycast/utils' toast for
// a read with no `onError`): History's toast since round 12 (VM walk 5 F3), Mac Status's since round 15 (VM walk 6 F4).
// Retry is the person's: nothing is asked again until they choose it.
import { Toast, showToast } from "@raycast/api";
import { ranOutOfTime } from "./mint-cli";
import { readFailure } from "./put-back-guard";

export function sayReadFailed(failure: Error, couldNot: string, retry: () => void): Promise<Toast> {
  const { title, text } = readFailure(failure, ranOutOfTime(failure), couldNot);
  return showToast({
    style: Toast.Style.Failure,
    title,
    message: text,
    primaryAction: {
      title: "Retry",
      onAction: (toast) => {
        void toast.hide();
        retry();
      },
    },
  });
}
