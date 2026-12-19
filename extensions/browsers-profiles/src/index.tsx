import { ActionPanel, List, Icon, Action, closeMainWindow, getPreferenceValues, LaunchProps } from "@raycast/api";

import { getFirefoxProfiles } from "./lib/firefox";
import { getChromiumProfiles } from "./lib/chromium";
import { getOrionProfiles } from "./lib/orion";
import { launchBrowser } from "./lib/browsers";
import { parseBrowserFilter } from "./lib/utils";
import { BrowserProfile } from "./lib/types";
import { useEffect, useState } from "react";

const getProfileIcon = (profile: BrowserProfile) =>
  profile.iconPath ? { fileIcon: profile.iconPath } : { source: `icons/${profile.icon}` };

export default function Command(props: LaunchProps<{ launchContext: { type: string; app: string; profile: string } }>) {
  const preferences = getPreferenceValues<Preferences.Index>();
  const enabledBrowsers = parseBrowserFilter(preferences["browsers.filter"]);

  const chromiumProfiles = getChromiumProfiles(enabledBrowsers);
  const firefoxProfiles = getFirefoxProfiles(enabledBrowsers);

  const orionProfiles = getOrionProfiles(enabledBrowsers);

  const browsers = [...chromiumProfiles, ...firefoxProfiles, ...orionProfiles];

  const [launched, setLaunched] = useState(false);
  useEffect(() => {
    (() => {
      if (!launched && props.launchContext) {
        const { type, app, profile } = props.launchContext;
        setLaunched(true);
        launchBrowser(type, app, profile);
        closeMainWindow({ clearRootSearch: true });
      }
    })();
  }, []);

  return (
    <List>
      {browsers.map((browser, index) => (
        <List.Section key={`browser-section-${index}`} title={browser.name}>
          {browser.profiles.map((profile, pindex) => (
            <List.Item
              key={`browser-profile-${pindex}`}
              icon={getProfileIcon(profile)}
              title={profile.label}
              accessories={[{ text: "Launch this profile", icon: Icon.Globe }]}
              actions={
                <ActionPanel>
                  <Action
                    icon={getProfileIcon(profile)}
                    title="Open Browser"
                    onAction={async () => {
                      launchBrowser(profile.type, profile.app, profile.path);
                      await closeMainWindow({ clearRootSearch: true });
                    }}
                  />
                  <Action.CopyToClipboard
                    title="Copy Deeplink"
                    content={`raycast://extensions/skydiver/browsers-profiles/index?context=${encodeURIComponent(JSON.stringify({ type: profile.type, app: profile.app, profile: profile.path }))}`}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
