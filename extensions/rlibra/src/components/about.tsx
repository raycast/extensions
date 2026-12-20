import { Action, ActionPanel, Detail, Icon } from "@raycast/api";

import { DEVELOPER_NAME, EXTENSION_TITLE, SITE_URL } from "../lib/constants";
import { UI } from "../lib/strings";

export function AboutView() {
  return (
    <Detail
      navigationTitle={UI.about.navigationTitle(EXTENSION_TITLE)}
      markdown={UI.about.markdown(EXTENSION_TITLE, DEVELOPER_NAME)}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title={UI.common.openOn2Libra}
            url={SITE_URL}
            icon={Icon.Globe}
          />
        </ActionPanel>
      }
    />
  );
}
