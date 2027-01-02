import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  List,
  Toast,
  closeMainWindow,
  confirmAlert,
  showHUD,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import type { LayoutInfo } from "./bridge";
import {
  allowApp,
  deleteLayout,
  listApps,
  listLayouts,
  previewLayout,
  restoreLayout,
  saveLayout,
  undoLayout,
} from "./cli";

type Refresh = () => void;

function message(error: unknown) {
  const detail = error instanceof Error ? error.message : String(error);
  // Helper launch errors can include the full path to the extension.
  return detail.includes("/") ? "Check your Rerack installation and try again." : detail;
}

// Each list shows its own error and Refresh action. Suppress the default reporting toast.
const inlineErrors = { onError: () => undefined };

async function run(title: string, operation: () => Promise<string>, refresh?: Refresh) {
  // Release focus before Mission Control switches desktops.
  if (!refresh) {
    await closeMainWindow();
    try {
      await showHUD(await operation());
    } catch (error) {
      // Keep local details out of diagnostics and remove the default Report Error action.
      const failure = await showFailureToast("Rerack could not finish", {
        title: "Rerack could not finish",
        message: message(error),
        primaryAction: { title: "Dismiss", onAction: (toast) => toast.hide() },
      });
      failure.secondaryAction = undefined;
    }
    return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    const result = await operation();
    toast.style = Toast.Style.Success;
    toast.title = result;
    refresh();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Rerack could not finish";
    toast.message = message(error);
    refresh();
  }
}

function RefreshAction({ refresh }: { refresh: Refresh }) {
  return (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );
}

function AccessAction() {
  return (
    <Action.Push
      title="Window Access"
      icon={Icon.Key}
      shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
      target={<Access />}
    />
  );
}

function Access() {
  const { data, isLoading, error, revalidate: refresh } = usePromise(listApps, [], inlineErrors);
  const apps = isLoading || error ? undefined : data;
  return (
    <List isLoading={isLoading} navigationTitle="Window Access" searchBarPlaceholder="Find an app by bundle ID…">
      {!isLoading && (
        <List.EmptyView
          title={error ? "Couldn’t Check Access" : "No Matching Apps"}
          description={error ? message(error) : "Open an app and refresh this list."}
          actions={
            <ActionPanel>
              <RefreshAction refresh={refresh} />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Window Access" subtitle="Raycast can read and move windows of allowed apps">
        {apps?.map(({ bundle, allowed, status }) => (
          <List.Item
            key={bundle}
            title={bundle}
            subtitle={status || undefined}
            icon={Icon.AppWindow}
            accessories={[
              { tag: { value: allowed ? "Allowed" : "Needs access", color: allowed ? Color.Green : Color.Orange } },
            ]}
            actions={
              <ActionPanel>
                {!allowed && (
                  <Action
                    title="Request Window Access"
                    icon={Icon.Key}
                    onAction={async () => {
                      if (
                        await confirmAlert({
                          title: `Request window control for ${bundle}?`,
                          message:
                            "Raycast needs access to read and move windows. Before macOS 27.3 this permission applies to all apps.",
                          primaryAction: { title: "Request Access" },
                        })
                      ) {
                        await run("Requesting access…", () => allowApp(bundle), refresh);
                      }
                    }}
                  />
                )}
                <RefreshAction refresh={refresh} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

function SaveLayout({ onSaved }: { onSaved: Refresh }) {
  const { pop } = useNavigation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit({ name }: { name: string }) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await saveLayout(name);
      onSaved();
      pop();
      await showToast({ style: Toast.Style.Success, title: result });
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      navigationTitle="Save Current Layout"
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Layout" icon={Icon.SaveDocument} onSubmit={submit} />
          <AccessAction />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Layout Name"
        placeholder="Development"
        autoFocus
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description text="Save windows and running apps across all desktops. Restore can bring minimized windows back into view, including private browser windows." />
    </Form>
  );
}

function RestoreAction({ name, onRestored }: { name: string; onRestored?: Refresh }) {
  const restore = () =>
    run("Restoring windows…", async () => {
      const result = await restoreLayout(name);
      onRestored?.();
      return result;
    });
  return <Action title="Restore Layout" icon={Icon.AppWindowGrid2x2} onAction={restore} />;
}

function Preview({ name }: { name: string }) {
  // Raycast can retain its last view after a HUD. Discard a completed preview
  // so reopening the extension cannot show moves that have already happened.
  const { pop } = useNavigation();
  const { data: preview, isLoading, error, revalidate: refresh } = usePromise(previewLayout, [name], inlineErrors);
  // usePromise retains the previous result while refreshing. Never restore from a stale preview.
  const data = isLoading || error || preview?.name !== name ? undefined : preview;
  const appCount = new Set(data?.reopen).size;
  const actions = (
    <ActionPanel>
      {data && <RestoreAction name={name} onRestored={pop} />}
      <RefreshAction refresh={refresh} />
      <AccessAction />
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} navigationTitle={`Preview · ${name}`} searchBarPlaceholder="Find a window…">
      {!isLoading && (
        <List.EmptyView
          title={
            !data
              ? "Preview Unavailable"
              : data.moves.length || data.reopen.length || data.skipped.length
                ? "No Matching Windows"
                : "All Windows in Place"
          }
          description={error ? message(error) : name}
          actions={actions}
        />
      )}
      {data && (
        <List.Section
          title={`${appCount} app${appCount === 1 ? "" : "s"} to reopen · ${data.moves.length} to move · ${data.unchanged} in place · ${data.skipped.length} skipped`}
        >
          {data.reopen.map((bundle, index) => (
            <List.Item
              key={`reopen-${index}`}
              title={bundle}
              icon={{ source: Icon.AppWindow, tintColor: Color.Green }}
              accessories={[{ tag: { value: "Try to reopen", color: Color.Green } }]}
              actions={actions}
            />
          ))}
          {data.moves.map(({ bundle, display, rect }, index) => (
            <List.Item
              key={`move-${index}`}
              title={bundle}
              icon={{ source: Icon.ArrowRight, tintColor: Color.Blue }}
              subtitle={`Display ${data.displays.findIndex((screen) => screen.id === display) + 1}`}
              accessories={[{ text: `${rect.w} × ${rect.h} at (${rect.x}, ${rect.y})` }]}
              actions={actions}
            />
          ))}
          {data.skipped.map((bundle, index) => (
            <List.Item
              key={`skip-${index}`}
              title={bundle}
              icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
              accessories={[{ text: "Will skip" }]}
              actions={actions}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function LayoutActions({
  layout,
  refresh,
  loadFailed,
}: {
  layout?: LayoutInfo;
  refresh: Refresh;
  loadFailed?: boolean;
}) {
  async function replace(name: string) {
    if (
      !(await confirmAlert({
        title: `Replace “${name}” with your current layout?`,
        message: "This permanently replaces the saved snapshot with your current windows and running apps.",
        primaryAction: { title: "Replace Layout", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    await run("Replacing layout…", () => saveLayout(name, { overwrite: true }), refresh);
  }

  async function remove(name: string) {
    if (
      !(await confirmAlert({
        title: `Delete “${name}”?`,
        message: "Permanently remove this layout from your Mac.",
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    await run("Deleting layout…", () => deleteLayout(name), refresh);
  }

  return (
    <ActionPanel>
      {layout && (
        <ActionPanel.Section>
          <RestoreAction name={layout.name} />
          <Action.Push
            title="Preview Restore"
            icon={Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
            target={<Preview name={layout.name} />}
          />
        </ActionPanel.Section>
      )}
      <ActionPanel.Section>
        {loadFailed && <RefreshAction refresh={refresh} />}
        <Action.Push
          title="Save Current Layout"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<SaveLayout onSaved={refresh} />}
        />
        <AccessAction />
        <Action
          title="Undo Last Restore"
          icon={Icon.Undo}
          shortcut={{ modifiers: ["cmd"], key: "z" }}
          onAction={() => run("Undoing restore…", undoLayout)}
        />
        {!loadFailed && <RefreshAction refresh={refresh} />}
      </ActionPanel.Section>
      {layout && (
        <ActionPanel.Section>
          <Action
            title="Replace with Current Layout"
            icon={Icon.SaveDocument}
            style={Action.Style.Destructive}
            onAction={() => replace(layout.name)}
          />
          <Action
            title="Delete Layout"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={() => remove(layout.name)}
          />
        </ActionPanel.Section>
      )}
    </ActionPanel>
  );
}

function layoutSize({ windows, apps }: LayoutInfo) {
  const count = `${windows} window${windows === 1 ? "" : "s"}`;
  return apps ? `${count} + ${apps} app${apps === 1 ? "" : "s"}` : count;
}

export default function Layouts() {
  const { data, isLoading, error, revalidate: refresh } = usePromise(listLayouts, [], inlineErrors);
  const layouts = isLoading || error ? undefined : data;
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Find a layout or press ⌘ K for actions…">
      {!isLoading && (
        <List.EmptyView
          icon={error ? Icon.ExclamationMark : Icon.AppWindowGrid2x2}
          title={error ? "Couldn’t Load Layouts" : layouts?.length ? "No Matching Layouts" : "Save Your First Layout"}
          description={
            error
              ? message(error)
              : layouts?.length
                ? "Try a different search or press Return to save a new layout."
                : "Press Return to save your current windows or ⌘ K to check Window Access."
          }
          actions={<LayoutActions refresh={refresh} loadFailed={!!error} />}
        />
      )}
      {layouts?.map((layout) =>
        layout.unavailable ? (
          <List.Item
            key={layout.name}
            title={layout.name}
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
            subtitle="Check the layout file and its permissions"
            actions={<LayoutActions refresh={refresh} />}
          />
        ) : (
          <List.Item
            key={layout.name}
            title={layout.name}
            icon={{ source: Icon.AppWindowGrid2x2, tintColor: Color.Blue }}
            accessories={[
              { icon: Icon.AppWindow, text: layoutSize(layout) },
              { icon: Icon.Monitor, text: `${layout.displays} display${layout.displays === 1 ? "" : "s"}` },
            ]}
            actions={<LayoutActions layout={layout} refresh={refresh} />}
          />
        ),
      )}
    </List>
  );
}
