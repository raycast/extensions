import { Action, ActionPanel, Color, Icon, Image, Keyboard, List, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { cluster } from "./cli";
import { fit, madeFor } from "./compat";
import { FileDetails } from "./file-details";
import { Install } from "./install-content";
import { getInstances, Instance, keywords } from "./instances";
import { Kind, KIND_TITLES, KINDS } from "./jar";
import { launch } from "./launch";
import { OneClientError } from "./oneclient";
import { Content, getContent, hashes, inOrder, remove, turnOff, turnOn } from "./packages";
import { DETAILS, shortcut } from "./shortcuts";
import { withToast } from "./toast";

export const KIND_ICONS: Record<Kind, Icon> = {
  mod: Icon.Box,
  resourcepack: Icon.Image,
  shader: Icon.Sun,
  datapack: Icon.Code,
  world: Icon.Globe,
  modpack: Icon.Layers,
};

async function getData(instance?: Instance) {
  const instances = instance ? [instance] : await getInstances();
  const content = await getContent(instances);
  return { instances, content };
}

async function checkForUpdates(instance: Instance) {
  await cluster(instance, "package", "outdated", "--check");
  const found = (await getContent([instance])).filter((c) => c.enabled && c.update).length;
  return found ? `${found} found` : "Everything is up to date";
}

const misfit = ({ kind, needs, instance }: Content) => fit({ kinds: [kind], needs }, instance) === "no";

function accessories(content: Content, scoped: boolean): List.Item.Accessory[] {
  const { update, instance, world, kind, enabled, hash } = content;
  return [
    ...(update ? [{ tag: { value: update, color: Color.Blue }, icon: Icon.ArrowUp, tooltip: "Update" }] : []),
    ...(misfit(content)
      ? [{ icon: { source: Icon.Warning, tintColor: Color.Orange }, tooltip: `Made for ${madeFor(content)}` }]
      : []),
    ...(world && kind !== "world" ? [{ text: world, icon: Icon.Globe }] : []),
    ...(scoped ? [] : [{ text: instance.name }]),
    ...(hash
      ? [
          enabled
            ? { icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "On" }
            : { icon: { source: Icon.Circle, tintColor: Color.SecondaryText }, tooltip: "Off" },
        ]
      : []),
  ];
}

const iconOf = ({ icon, kind }: Content): Image.ImageLike =>
  icon ? { source: icon, fallback: KIND_ICONS[kind] } : KIND_ICONS[kind];

interface Props {
  instance?: Instance;
  pick?: { kinds: Kind[]; title: string; onPick: (content: Content) => Promise<void> };
}

export function ContentList({ instance, pick }: Props) {
  const { data, error, isLoading, revalidate } = usePromise(getData, [instance], { onError: () => {} });
  const [filter, setFilter] = useState(instance ? "all" : "");
  const changing = useRef(false);

  const shown = data?.content.filter(
    (c) =>
      (filter === "all" || filter === `kind ${c.kind}` || filter === `in ${c.instance.folder_name}`) &&
      (!pick || pick.kinds.includes(c.kind)),
  );
  const updates = shown?.filter((c) => c.enabled && c.update) ?? [];

  const once = async (work: () => Promise<unknown>) => {
    if (changing.current) {
      await showToast({ style: Toast.Style.Failure, title: "Another change is still running" });
      return;
    }
    changing.current = true;
    try {
      await work();
    } finally {
      changing.current = false;
      revalidate();
    }
  };
  const change = (doing: string, done: string, failed: string, work: () => Promise<false | void | string>) =>
    once(() => withToast(doing, done, failed, () => inOrder(async () => (await work()) ?? undefined)));
  const perInstance =
    (contents: Content[], work: (instance: Instance, hashes: string[]) => Promise<unknown>) => async () => {
      for (const i of new Set(contents.map((c) => c.instance))) {
        await work(i, hashes(contents.filter((c) => c.instance === i)));
      }
    };
  const update = (contents: Content[]) => {
    const what = contents.length === 1 ? contents[0].name : `${contents.length} items`;
    return change(
      `Updating ${what}`,
      `Updated ${what}`,
      `Could not update ${what}`,
      perInstance(contents, (i, old) => cluster(i, "package", "update", ...old)),
    );
  };

  const deleteAll = (contents: Content[], name: string) =>
    change(`Deleting ${name}`, `Deleted ${name}`, `Could not delete ${name}`, () => remove(contents, name));

  const deleteOff = (i: Instance) => {
    const off = shown!.filter((c) => c.instance === i && c.hash && !c.enabled);
    if (off.length < 2) return null;
    return (
      <Action
        title={`Delete All ${off.length} Turned off…`}
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={Keyboard.Shortcut.Common.RemoveAll}
        onAction={() => deleteAll(off, `${off.length} turned off items`)}
      />
    );
  };

  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  const installNew = !pick && (
    <Action.Push
      title="Install Content"
      icon={Icon.Download}
      shortcut={shortcut("i")}
      target={<Install instance={instance} />}
      onPop={revalidate}
    />
  );

  const item = (c: Content) => (
    <List.Item
      key={`${c.instance.id} ${c.hash ?? c.path}`}
      icon={iconOf(c)}
      title={c.name}
      subtitle={c.version}
      keywords={[...c.ids, c.file, KIND_TITLES[c.kind], ...keywords(c.instance), ...(c.world ? [c.world] : [])]}
      accessories={accessories(c, filter.startsWith("in ") || !!instance)}
      actions={
        <ActionPanel>
          {pick ? (
            <Action title={pick.title} icon={Icon.Switch} onAction={() => once(() => pick.onPick(c))} />
          ) : c.hash && c.enabled ? (
            <Action
              title="Turn off"
              icon={Icon.Circle}
              onAction={() =>
                change(`Turning off ${c.name}`, `${c.name} is off`, `Could not turn off ${c.name}`, () =>
                  turnOff(c, [c.hash!]),
                )
              }
            />
          ) : c.hash ? (
            <Action
              title="Turn on"
              icon={Icon.CheckCircle}
              onAction={() =>
                change(`Turning on ${c.name}`, `${c.name} is on`, `Could not turn on ${c.name}`, () =>
                  getContent([c.instance]).then((installed) => turnOn(c, installed)),
                )
              }
            />
          ) : null}
          <Action.Push
            title="Show Details"
            icon={Icon.Info}
            shortcut={DETAILS}
            target={
              <FileDetails
                title={c.name}
                path={c.path}
                kinds={[c.kind]}
                contents={c}
                place={[c.instance.name, c.world, c.enabled ? "on" : "off"].filter(Boolean).join(", ")}
                hash={c.hash}
              />
            }
          />
          <Action.ShowInFinder path={c.path} />
          {!pick && (
            <>
              <Action
                title="Delete"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => deleteAll([c], c.name)}
              />
              {deleteOff(c.instance)}
              <ActionPanel.Section>
                {c.kind !== "world" && (
                  <Action.Push
                    title="Install Replacement…"
                    icon={Icon.Switch}
                    shortcut={shortcut("i", "shift")}
                    target={<Install instance={c.instance} replaces={c} />}
                    onPop={revalidate}
                  />
                )}
                {installNew}
              </ActionPanel.Section>
              <ActionPanel.Section title="Updates">
                {c.update && (
                  <Action
                    title={`Update to ${c.update}`}
                    icon={Icon.ArrowUp}
                    shortcut={shortcut("u")}
                    onAction={() => update([c])}
                  />
                )}
                {updates.length > 1 && (
                  <Action
                    title={`Update All ${updates.length}`}
                    icon={Icon.ArrowUpCircle}
                    shortcut={shortcut("u", "shift")}
                    onAction={() => update(updates)}
                  />
                )}
                <Action
                  title={`Check ${c.instance.name} for Updates`}
                  icon={Icon.MagnifyingGlass}
                  onAction={() =>
                    change("Checking for updates", "Checked for updates", "Could not check for updates", () =>
                      checkForUpdates(c.instance),
                    )
                  }
                />
              </ActionPanel.Section>
              {!instance && (
                <Action title={`Launch ${c.instance.name}`} icon={Icon.Play} onAction={() => launch(c.instance)} />
              )}
            </>
          )}
          {refresh}
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={pick?.title ?? instance?.name}
      searchBarPlaceholder="Search by name, or by type such as “shader”"
      searchBarAccessory={
        data && (
          <List.Dropdown
            id={instance ? undefined : "instance"}
            storeValue={!instance}
            tooltip={instance ? "Type" : "Instance"}
            onChange={setFilter}
          >
            {instance && <List.Dropdown.Item value="all" title="All Content" />}
            {instance
              ? (pick?.kinds ?? KINDS.filter((k) => k !== "modpack")).map((kind) => (
                  <List.Dropdown.Item key={kind} value={`kind ${kind}`} title={`${KIND_TITLES[kind]}s`} />
                ))
              : data.instances.map((i) => (
                  <List.Dropdown.Item key={i.id} value={`in ${i.folder_name}`} title={i.name} />
                ))}
            {!instance && <List.Dropdown.Item value="all" title="All Instances" />}
          </List.Dropdown>
        )
      }
    >
      {error ? (
        <OneClientError error={error} retry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Box}
          title={pick ? "Nothing to Replace" : "No Content"}
          actions={
            <ActionPanel>
              {installNew}
              {refresh}
            </ActionPanel>
          }
        />
      )}
      {KINDS.map((kind) => (
        <List.Section key={kind} title={`${KIND_TITLES[kind]}s`}>
          {shown?.filter((c) => c.kind === kind).map(item)}
        </List.Section>
      ))}
    </List>
  );
}

export default function ManageContent() {
  return <ContentList />;
}
