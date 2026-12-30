import { showFailureToast } from "@raycast/utils";
import { describeIssue } from "./messages";
import { openReadme } from "./open-target";
import type { UserIssue } from "./types";

export async function showIssueToast(issue: UserIssue): Promise<void> {
  const copy = describeIssue(issue);
  await showFailureToast(copy.message, {
    title: copy.title,
    message: copy.message,
    primaryAction: copy.readmeAction
      ? {
          title: "Open README",
          onAction: (toast) => {
            void openReadme();
            void toast.hide();
          },
        }
      : undefined,
  });
}
