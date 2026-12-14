import {
  Action,
  ActionPanel,
  Alert,
  Application,
  confirmAlert,
  Form,
  getApplications,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { ReactNode, useState } from "react";
import { usePromise } from "@raycast/utils";
import { showFailure, toggleFrontApp } from "./feedback";
import { lull } from "./lull";
import { Failure, inlineError, RefreshAction, Run, useStatus } from "./status";

type App = Application & { bundleId: string };

async function loadApps() {
  const apps = (await getApplications()).filter((app): app is App => !!app.bundleId);
  return new Map(apps.sort((a, b) => a.name.localeCompare(b.name)).map((app) => [app.bundleId, app]));
}

function appIcon(app?: App) {
  return app ? { fileIcon: app.path } : Icon.AppWindow;
}

function AddApp({ apps, run }: { apps: App[]; run: Run }) {
  const { pop } = useNavigation();
  return (
    <List navigationTitle="Add Ignored App" searchBarPlaceholder="Search installed apps…">
      {apps.map((app) => (
        <List.Item
          key={app.bundleId}
          icon={appIcon(app)}
          title={app.name}
          keywords={[app.bundleId]}
          actions={
            <ActionPanel>
              <Action
                title="Ignore App"
                icon={Icon.EyeDisabled}
                onAction={async () => {
                  if (await run("ignore", "add", app.bundleId)) pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function AddGroup({ apps, run }: { apps: App[]; run: Run }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  return (
    <Form
      navigationTitle="New App Group"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Group"
            icon={Icon.Plus}
            onSubmit={async ({ members }: { members: string[] }) => {
              const ids = [...new Set(members)];
              if (ids.length < 2) return setError("Choose at least two different apps.");
              if (await run("group", "add", ...ids)) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TagPicker
        id="members"
        title="Apps"
        placeholder="Choose at least two apps"
        error={error}
        onChange={() => setError(undefined)}
      >
        {apps.map((app) => (
          <Form.TagPicker.Item key={app.bundleId} value={app.bundleId} title={app.name} icon={appIcon(app)} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}

export function AppList({ groups = false, nested = false }: { groups?: boolean; nested?: boolean }) {
  const { data, error, revalidate } = usePromise(loadApps, [], inlineError);
  const { status, error: statusError, run, refresh } = useStatus();
  const title = groups ? "App Groups" : "Ignored Apps";
  const placeholder = groups ? "Search app groups…" : "Search ignored apps…";
  const navigation = nested ? { navigationTitle: title } : {};
  if (error) return <Failure {...navigation} error={error} retry={revalidate} />;
  if (statusError) return <Failure {...navigation} error={statusError} retry={refresh} />;
  if (!data || !status) return <List isLoading {...navigation} searchBarPlaceholder={placeholder} />;
  const apps = Array.from(data.values());
  const name = (id: string) => data.get(id)?.name ?? id;

  const add = groups ? (
    <Action.Push title="Add Group" icon={Icon.Plus} target={<AddGroup apps={apps} run={run} />} />
  ) : (
    <Action.Push
      title="Add App"
      icon={Icon.Plus}
      target={<AddApp apps={apps.filter((app) => !status.ignored.includes(app.bundleId))} run={run} />}
    />
  );
  const toggle = !groups && (
    <Action
      title="Toggle Front App"
      icon={Icon.Switch}
      onAction={async () => {
        try {
          const title = await toggleFrontApp(run, status);
          if (title) await showToast({ style: Toast.Style.Success, title });
        } catch (error) {
          await showFailure(error);
        }
      }}
    />
  );
  const actions = (remove?: ReactNode) => (
    <ActionPanel>
      {add}
      {toggle}
      {remove}
      <RefreshAction refresh={refresh} />
    </ActionPanel>
  );

  const removeGroup = async (index: number, label: string) => {
    if (
      !(await confirmAlert({
        title: "Remove App Group?",
        message: label,
        primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    try {
      // The CLI removes by position. Check again after the confirmation dialog.
      const latest = await lull("status");
      if (JSON.stringify(latest.groups[index]) !== JSON.stringify(status.groups[index])) {
        refresh();
        throw new Error("The group changed. Review the list and try again.");
      }
      await run("group", "remove", String(index + 1));
    } catch (e) {
      await showFailure(e);
    }
  };

  return (
    <List {...navigation} searchBarPlaceholder={placeholder} actions={actions()}>
      <List.EmptyView
        title={groups ? "No App Groups" : "No Ignored Apps"}
        icon={groups ? Icon.AppWindowGrid2x2 : Icon.EyeDisabled}
        actions={actions()}
      />
      {groups
        ? status.groups.map((members, index) => {
            const label = members.map(name).join(" + ");
            return (
              <List.Item
                key={`${index}-${members.join(",")}`}
                title={label}
                icon={appIcon(data.get(members[0]))}
                keywords={members}
                actions={actions(
                  <Action
                    title="Remove Group"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => removeGroup(index, label)}
                  />,
                )}
              />
            );
          })
        : status.ignored.map((id) => (
            <List.Item
              key={id}
              title={name(id)}
              icon={appIcon(data.get(id))}
              keywords={[id]}
              actions={actions(
                <Action
                  title="Remove from Ignored Apps"
                  icon={Icon.MinusCircle}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    await run("ignore", "remove", id);
                  }}
                />,
              )}
            />
          ))}
    </List>
  );
}

export default function Command() {
  return <AppList />;
}
