import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  APP_STORE_URL,
  deactivateScene,
  executeScene,
  isProRequiredError,
  listScenes,
  WEBSITE_URL,
  type ActionResponse,
} from "./api";

export default function RunSceneCommand() {
  const { data, isLoading, error, revalidate } = usePromise(listScenes);

  async function runSceneAction(
    label: string,
    fn: () => Promise<ActionResponse>,
  ) {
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
        revalidate();
        return;
      }
      await showToast({ style: Toast.Style.Success, title: label });
      revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Could not reach Itsyhome" });
    }
  }

  const proRequired = isProRequiredError(error);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search HomeKit and Home Assistant scenes..."
    >
      {error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={
            proRequired ? "Itsyhome Pro required" : "Cannot connect to Itsyhome"
          }
          description={
            proRequired
              ? "The local webhook server requires Itsyhome Pro. Unlock Pro in Itsyhome Settings to run scenes from Raycast."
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
        (data ?? []).map((scene) => {
          const isActive = Boolean(scene.state?.on);
          return (
            <List.Item
              key={scene.name}
              title={scene.name}
              icon={{
                source: Icon.Stars,
                tintColor: isActive ? Color.Green : Color.PrimaryText,
              }}
              accessories={
                isActive
                  ? [{ tag: { value: "Active", color: Color.Green } }]
                  : []
              }
              actions={
                <ActionPanel>
                  <Action
                    title="Run Scene"
                    icon={Icon.Play}
                    onAction={() =>
                      runSceneAction(`Ran "${scene.name}"`, () =>
                        executeScene(scene.name),
                      )
                    }
                  />
                  <Action
                    title="Turn off Scene"
                    icon={Icon.CircleDisabled}
                    onAction={() =>
                      runSceneAction(`Turned off "${scene.name}"`, () =>
                        deactivateScene(scene.name),
                      )
                    }
                  />
                  <Action.CopyToClipboard
                    title="Copy Deep Link"
                    shortcut={Keyboard.Shortcut.Common.Copy}
                    content={`itsyhome://scene/${encodeURIComponent(scene.name)}`}
                  />
                  <Action
                    title="Refresh Scenes"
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
