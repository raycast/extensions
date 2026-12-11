import { Action, ActionPanel, Icon, List, closeMainWindow, open, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { startLink } from "./link";
import { presetDetail } from "./format";
import { Bastion, BastionPreset, IntegrationOffError, loadBastion } from "./status";

export default function StartPreset() {
  const { data, error, isLoading } = usePromise(loadBastion);

  if (error) {
    const isOff = error instanceof IntegrationOffError;
    return (
      <List>
        <List.EmptyView
          icon={Icon.Lock}
          title={isOff ? "Raycast is off in Bastion" : "Could not read Bastion's status"}
          description={error.message}
        />
      </List>
    );
  }

  const session = data?.status.session;
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search presets">
      {session ? (
        <List.EmptyView icon={Icon.Clock} title="A session is running" description="Start a preset once it ends." />
      ) : (
        <List.EmptyView icon={Icon.List} title="No presets" description="Save presets on Bastion's Now screen." />
      )}
      {!session &&
        data?.status.presets.map((preset) => (
          <List.Item
            key={preset.id}
            icon={preset.isLocked ? Icon.Lock : Icon.Play}
            title={preset.name}
            accessories={[{ text: presetDetail(preset) }]}
            actions={
              <ActionPanel>
                <Action
                  title={preset.isLocked ? "Open in Bastion" : "Start Session"}
                  icon={Icon.Play}
                  onAction={() => start(data, preset)}
                />
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}

async function start(bastion: Bastion, preset: BastionPreset): Promise<void> {
  try {
    await open(startLink(bastion.status, preset, bastion.token));
    await closeMainWindow();
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not reach Bastion",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
