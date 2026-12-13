import {
  Action,
  ActionPanel,
  Icon,
  List,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  APP_STORE_URL,
  encodeTarget,
  groupTarget,
  isProRequiredError,
  listGroups,
  toggleTarget,
  turnOffTarget,
  turnOnTarget,
  WEBSITE_URL,
  type ActionResponse,
} from "./api";

async function runAction(label: string, fn: () => Promise<ActionResponse>) {
  try {
    const res = await fn();
    if (res.status === "error") {
      await showToast({
        style: Toast.Style.Failure,
        title: label,
        message: res.message || "Failed",
      });
      return;
    }
    if (res.status === "partial") {
      await showToast({
        style: Toast.Style.Failure,
        title: `${label} (partially completed)`,
        message: res.message || "Some devices could not be updated",
      });
      return;
    }
    await showToast({ style: Toast.Style.Success, title: label });
  } catch (err) {
    await showFailureToast(err, { title: "Could not reach Itsyhome" });
  }
}

export default function ToggleGroupCommand() {
  const { data, isLoading, error, revalidate } = usePromise(listGroups);
  const proRequired = isProRequiredError(error);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Itsyhome groups..."
    >
      {error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={
            proRequired ? "Itsyhome Pro required" : "Cannot connect to Itsyhome"
          }
          description={
            proRequired
              ? "The local webhook server requires Itsyhome Pro. Unlock Pro in Itsyhome Settings to toggle groups from Raycast."
              : "Make sure Itsyhome is running on your Mac with the webhook server enabled (Settings → Webhooks, Pro feature)."
          }
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action.OpenInBrowser
                title="Get Itsyhome on the Mac App Store"
                url={APP_STORE_URL}
              />
              <Action.OpenInBrowser
                title="Visit Itsyhome.app"
                url={WEBSITE_URL}
              />
            </ActionPanel>
          }
        />
      ) : (
        (data ?? []).map((group) => {
          const target = groupTarget(group);
          return (
            <List.Item
              key={target}
              title={group.name}
              subtitle={group.room || "Global group"}
              icon={Icon.AppWindowGrid2x2}
              accessories={[
                {
                  text: `${group.devices} ${group.devices === 1 ? "device" : "devices"}`,
                },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Toggle Group"
                    icon={Icon.Switch}
                    onAction={() =>
                      runAction(`Toggled ${group.name}`, () =>
                        toggleTarget(target),
                      )
                    }
                  />
                  <Action
                    title="Turn on"
                    icon={Icon.Power}
                    onAction={() =>
                      runAction(`Turned on ${group.name}`, () =>
                        turnOnTarget(target),
                      )
                    }
                  />
                  <Action
                    title="Turn off"
                    icon={Icon.CircleDisabled}
                    onAction={() =>
                      runAction(`Turned off ${group.name}`, () =>
                        turnOffTarget(target),
                      )
                    }
                  />
                  <Action.CopyToClipboard
                    title="Copy Deep Link"
                    shortcut={Keyboard.Shortcut.Common.Copy}
                    content={`itsyhome://toggle/${encodeTarget(target)}`}
                  />
                  <Action
                    title="Refresh Groups"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
