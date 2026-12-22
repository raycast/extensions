import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  useNavigation,
} from "@raycast/api";
import { useMemo } from "react";
import {
  formatScalePolicy,
  getModePoliciesList,
  SITE_URLS,
} from "./lib/images";
import { UpscaleImagesView } from "./upscale-images";

export default function ViewModesCommand() {
  const { push } = useNavigation();
  const modes = useMemo(() => getModePoliciesList(), []);

  return (
    <List isShowingDetail searchBarPlaceholder="Search AI upscaling modes...">
      {modes.map((policy) => (
        <List.Item
          key={policy.modeCode}
          icon={policy.tier === "core" ? Icon.Stars : Icon.Wand}
          title={policy.modeName}
          accessories={[
            {
              tag: {
                value: policy.creditHint,
                color: policy.tier === "core" ? Color.Blue : Color.Purple,
              },
            },
          ]}
          detail={
            <List.Item.Detail
              markdown={`### ${policy.modeName} (\`${policy.modeCode}\`)\n\n${policy.description}`}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label
                    title="Mode Code"
                    text={policy.modeCode}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Tier"
                    text={policy.tier === "core" ? "Core" : "Specialized"}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Scale Options"
                    text={formatScalePolicy(policy)}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Max Output"
                    text={
                      policy.maxOutputMegapixels !== null
                        ? `${policy.maxOutputMegapixels} MP`
                        : "Auto"
                    }
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Credit Hint"
                    text={policy.creditHint}
                  />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <Action
                title={`Upscale with ${policy.modeName}`}
                icon={Icon.Wand}
                onAction={() =>
                  push(<UpscaleImagesView initialMode={policy.modeCode} />)
                }
              />
              <Action.CopyToClipboard
                title="Copy Mode Code"
                content={policy.modeCode}
              />
              <Action.OpenInBrowser
                title="Open Bulk Image Upscaler"
                url={SITE_URLS.home}
              />
              <Action.OpenInBrowser
                title="View Credit Plans & Pricing"
                url={SITE_URLS.pricing}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
