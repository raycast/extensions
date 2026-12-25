import { Action, ActionPanel, Alert, Color, Form, Icon, List, confirmAlert, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { useAggregateSnapshot } from "./hooks/use-aggregate-snapshot";
import { runHerdr, runHerdrJson } from "./lib/herdr";
import { collectPluginActions, type PluginInfo } from "./lib/plugins";
import type { HerdrTarget } from "./lib/types";
import { runAction, shortcuts } from "./lib/ui";

async function getPlugins(target: HerdrTarget) {
  const response = await runHerdrJson<{ plugins: PluginInfo[] }>(["plugin", "list", "--json"], { target });
  const plugins = response.plugins || [];
  return { plugins, actions: collectPluginActions(plugins) };
}

function InstallPluginForm({ onDone }: { onDone: () => void | Promise<void> }) {
  const [source, setSource] = useState("");
  const [ref, setRef] = useState("");
  const [error, setError] = useState<string>();
  const { pop } = useNavigation();

  async function submit() {
    const value = source.trim();
    if (!/^[^/\s]+\/[^/\s]+(?:\/[^\s]+)*$/.test(value)) {
      setError("Use GitHub shorthand such as owner/repo or owner/repo/subdirectory.");
      return;
    }
    if (
      !(await confirmAlert({
        title: `Install plugin from ${value}?`,
        message:
          "Herdr will download this repository and may run the build commands declared by its manifest. Only install code you trust.",
        primaryAction: { title: "Install Plugin" },
      }))
    )
      return;
    const success = await runAction(
      "Installing plugin",
      async () => {
        const args = ["plugin", "install", value];
        if (ref.trim()) args.push("--ref", ref.trim());
        args.push("--yes");
        await runHerdr(args, { timeout: 300_000, local: true });
      },
      { success: "Plugin Installed", onSuccess: onDone },
    );
    if (success) pop();
  }

  return (
    <Form
      navigationTitle="Install Plugin"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Install Plugin" icon={Icon.Download} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="source"
        title="GitHub Repository"
        placeholder="owner/repo or owner/repo/subdirectory"
        value={source}
        onChange={(value) => {
          setSource(value);
          setError(undefined);
        }}
        error={error}
        autoFocus
      />
      <Form.TextField id="ref" title="Git Ref" placeholder="Default branch" value={ref} onChange={setRef} />
      <Form.Description text="The trust preview is summarized in the confirmation. Herdr installs with its noninteractive --yes mode after you confirm." />
    </Form>
  );
}

export default function Command() {
  const aggregate = useAggregateSnapshot();
  const targets = aggregate.targets;
  const [selectedKey, setSelectedKey] = useState<string>();
  const target = targets.find((item) => item.key === selectedKey) ?? targets[0];
  const local = target?.kind === "local";
  const data = useCachedPromise(
    async (key: string) => {
      const selected = targets.find((item) => item.key === key);
      return selected ? getPlugins(selected) : { plugins: [], actions: [] };
    },
    [target?.key ?? ""],
    { keepPreviousData: true, execute: target !== undefined },
  );

  async function uninstall(plugin: PluginInfo) {
    if (
      !(await confirmAlert({
        title: `Uninstall “${plugin.name}”?`,
        message:
          "The plugin is unregistered. Herdr-managed checkout files are also removed; locally linked source files are left intact.",
        primaryAction: { title: "Uninstall Plugin", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    await runAction(
      "Uninstalling plugin",
      () => runHerdr(["plugin", "uninstall", plugin.plugin_id], { local: true }).then(() => undefined),
      {
        success: "Plugin Uninstalled",
        onSuccess: data.revalidate,
      },
    );
  }

  return (
    <List
      isLoading={data.isLoading}
      searchBarPlaceholder="Search plugins and workflow actions…"
      searchBarAccessory={
        targets.length > 1 ? (
          <List.Dropdown tooltip="Target" value={target?.key ?? ""} onChange={setSelectedKey}>
            {targets.map((item) => (
              <List.Dropdown.Item key={item.key} value={item.key} title={item.label} />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      <List.EmptyView
        icon={Icon.Plug}
        title="No Herdr Plugins"
        description="Install a plugin from GitHub to add workflow actions and panes."
      />
      {(data.data?.actions || []).length > 0 ? (
        <List.Section title="Actions" subtitle={`${data.data?.actions.length || 0}`}>
          {(data.data?.actions || []).map((action) => (
            <List.Item
              key={`${target?.key}:${action.plugin_id}.${action.action_id}`}
              icon={Icon.Bolt}
              title={action.title}
              subtitle={action.description || action.plugin_id}
              accessories={(action.contexts || []).map((context) => ({ tag: context }))}
              actions={
                <ActionPanel>
                  <Action
                    title="Invoke Plugin Action"
                    icon={Icon.Play}
                    onAction={() =>
                      runAction(
                        "Invoking plugin action",
                        () =>
                          runHerdr(
                            ["plugin", "action", "invoke", action.action_id, "--plugin", action.plugin_id],
                            target ? { target } : {},
                          ).then(() => undefined),
                        {
                          success: `${action.title} Started`,
                          onSuccess: data.revalidate,
                        },
                      )
                    }
                  />
                  <Action.CopyToClipboard
                    title="Copy Qualified Action ID"
                    content={`${action.plugin_id}.${action.action_id}`}
                    shortcut={shortcuts.copyId}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={shortcuts.refresh}
                    onAction={data.revalidate}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
      <List.Section title="Installed Plugins" subtitle={`${data.data?.plugins.length || 0}`}>
        {(data.data?.plugins || []).map((plugin) => (
          <List.Item
            key={plugin.plugin_id}
            icon={{ source: Icon.Plug, tintColor: plugin.enabled ? Color.Green : Color.SecondaryText }}
            title={plugin.name}
            subtitle={plugin.description || plugin.plugin_id}
            accessories={[
              ...(plugin.warnings?.length
                ? [
                    {
                      tag: {
                        value: `${plugin.warnings.length} warning${plugin.warnings.length === 1 ? "" : "s"}`,
                        color: Color.Orange,
                      },
                    },
                  ]
                : []),
              { tag: plugin.enabled ? "Enabled" : "Disabled" },
              { text: `v${plugin.version}` },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title={plugin.enabled ? "Disable Plugin" : "Enable Plugin"}
                  icon={plugin.enabled ? Icon.Pause : Icon.Play}
                  onAction={() =>
                    runAction(
                      `${plugin.enabled ? "Disabling" : "Enabling"} plugin`,
                      () =>
                        runHerdr(
                          ["plugin", plugin.enabled ? "disable" : "enable", plugin.plugin_id],
                          target ? { target } : {},
                        ).then(() => undefined),
                      {
                        success: `Plugin ${plugin.enabled ? "Disabled" : "Enabled"}`,
                        onSuccess: data.revalidate,
                      },
                    )
                  }
                />
                {local ? (
                  <>
                    <Action.Push
                      title="Install Another Plugin"
                      icon={Icon.Download}
                      target={<InstallPluginForm onDone={data.revalidate} />}
                    />
                    <Action.ShowInFinder path={plugin.plugin_root} shortcut={shortcuts.copyPath} />
                    <Action
                      title="Uninstall Plugin"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={shortcuts.delete}
                      onAction={() => uninstall(plugin)}
                    />
                  </>
                ) : null}
                <Action.CopyToClipboard title="Copy Plugin ID" content={plugin.plugin_id} shortcut={shortcuts.copyId} />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={shortcuts.refresh}
                  onAction={data.revalidate}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {!data.isLoading && local ? (
        <List.Section title={(data.data?.plugins.length || 0) > 0 ? "Add" : "Get Started"}>
          <List.Item
            icon={Icon.Download}
            title={(data.data?.plugins.length || 0) > 0 ? "Install Plugin from GitHub" : "Install Your First Plugin"}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Install Plugin"
                  icon={Icon.Download}
                  target={<InstallPluginForm onDone={data.revalidate} />}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
    </List>
  );
}
