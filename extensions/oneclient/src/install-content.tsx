import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { basename } from "node:path";
import { useEffect, useRef, useState } from "react";
import { oneclient } from "./cli";
import { madeFor } from "./compat";
import { Download, downloadsFolder, getDownloads, sameRelease, title } from "./downloads";
import { FileDetails } from "./file-details";
import { bestInstance, InstallForm } from "./install-form";
import { useInstall } from "./install-warning";
import { getInstances, Instance } from "./instances";
import { KIND_TITLES } from "./jar";
import { offerRestart, relaunch } from "./launch";
import { getRunning } from "./games";
import { download, Link, looksLikeLink, parseLink } from "./links";
import { ContentList, KIND_ICONS } from "./manage-content";
import { OneClientError } from "./oneclient";
import { PackSource, PackView } from "./pack-view";
import { addPackage, Content, getContent, inOrder, remove, swap } from "./packages";
import { fitsProject, Project, projectUrl, Provider, PROVIDERS, searchProjects } from "./projects";
import { DETAILS, shortcut } from "./shortcuts";
import { withToast } from "./toast";

interface Scope {
  instance?: Instance;
  replaces?: Content;
  onDone?: () => void;
}

async function getData() {
  const instances = await getInstances();
  const [installed, copied, files, running] = await Promise.all([
    getContent(instances),
    Clipboard.readText().catch(() => undefined),
    getDownloads().then(
      (downloads) => ({ downloads, problem: undefined }),
      (error: Error) => ({ downloads: [], problem: error.message }),
    ),
    getRunning().catch(() => []),
  ]);
  return { instances, installed, copied: parseLink(copied), running: running.map((g) => g.id), ...files };
}

function ChooseFiles(scope: Scope) {
  const { push } = useNavigation();
  return (
    <Form
      navigationTitle="Choose Files"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Continue"
            icon={Icon.ArrowRight}
            onSubmit={({ files }: { files: string[] }) => {
              if (files.length) push(<InstallForm paths={files} {...scope} />);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker id="files" title="Files" canChooseDirectories={false} />
    </Form>
  );
}

const useAdd =
  (name: string, url: string, onDone?: () => void) =>
  (where: string, work: () => Promise<unknown>, instance?: Instance) =>
    withToast(
      `Installing ${name} in ${where}`,
      `Installed ${name}`,
      `Could not install ${name}`,
      async (toast) => {
        if ((await inOrder(work)) === false) return false;
        onDone?.();
        return [where, instance && (await offerRestart(toast, [instance]))].filter(Boolean).join(" · ");
      },
      `${url} ${instance?.id}`,
    );

interface InstallInProps {
  instances: Instance[];
  install: (instance: Instance) => Promise<unknown>;
  add: ReturnType<typeof useAdd>;
}

function InstallIn({ instances, install, add }: InstallInProps) {
  const action = (i: Instance, title: string) => (
    <Action key={i.id} title={title} icon={Icon.Download} onAction={() => add(i.name, () => install(i), i)} />
  );
  if (instances.length < 2) return instances.map((i) => action(i, `Install in ${i.name}`));
  return (
    <ActionPanel.Submenu title="Install in…" icon={Icon.Download}>
      {instances.map((i) => action(i, i.name))}
    </ActionPanel.Submenu>
  );
}

const isPack = (path: string) => /\.mrpack$/i.test(path);

const OpenPack = ({ source, scope }: { source: PackSource; scope: Scope }) => (
  <Action.Push title="Open Modpack" icon={Icon.Layers} target={<PackView source={source} {...scope} />} />
);

function installedTag(names: string[]) {
  if (!names.length) return [];
  const value = names.length > 1 ? `${names.length} instances` : names[0];
  return [{ tag: { value, color: Color.Green }, icon: Icon.Check, tooltip: `Installed in ${names.join(", ")}` }];
}

interface ProjectProps {
  project: Project;
  instances: Instance[];
  installed: Content[];
  scope: Scope;
}

function ProjectItem({ project, instances, installed, scope }: ProjectProps) {
  const { id, name, provider, content_type, icon_url, author, summary, downloads } = project;
  const url = projectUrl(project);
  const add = useAdd(name, url, scope.onDone);
  const source = `${provider === "CurseForge" ? "cf" : "mr"}:${id}`;
  const fitting = scope.instance ? [scope.instance] : instances.filter((i) => fitsProject(project, i));
  const has = (i: Instance) => installed.some((c) => c.project === id && c.enabled && c.instance.id === i.id);
  const modpack = content_type === "modpack";
  return (
    <List.Item
      icon={icon_url ? { source: icon_url, fallback: KIND_ICONS[content_type] } : KIND_ICONS[content_type]}
      title={name}
      subtitle={author}
      accessories={[
        ...installedTag(fitting.filter(has).map((i) => i.name)),
        { text: KIND_TITLES[content_type] },
        {
          text: Intl.NumberFormat("en", { notation: "compact" }).format(downloads),
          icon: Icon.Download,
          tooltip: "Downloads",
        },
      ]}
      actions={
        <ActionPanel title={summary}>
          {modpack && provider === "Modrinth" ? (
            <OpenPack source={{ project: id }} scope={scope} />
          ) : modpack ? (
            <Action
              title="Install as New Instance"
              icon={Icon.Plus}
              onAction={() =>
                add("a new instance", () => oneclient("import", "modpack", "--provider", provider.toLowerCase(), id))
              }
            />
          ) : (
            <InstallIn instances={fitting.filter((i) => !has(i))} install={(i) => addPackage(i, source)} add={add} />
          )}
          <Action.OpenInBrowser url={url} />
        </ActionPanel>
      }
    />
  );
}

function LinkItem({ link, instances, scope }: { link: Link; instances: Instance[]; scope: Scope }) {
  const { push } = useNavigation();
  const { url, name } = link;
  const add = useAdd(name, url, scope.onDone);
  return (
    <List.Item
      icon={Icon.Link}
      title={name}
      subtitle={new URL(url).hostname.replace(/^www\./, "")}
      keywords={[url]}
      actions={
        <ActionPanel>
          {link.type === "file" && (
            <Action
              title="Download and Install…"
              icon={Icon.Download}
              onAction={async () => {
                let path = "";
                const done = await withToast(
                  `Downloading ${name}`,
                  `Downloaded ${name}`,
                  `Could not download ${name}`,
                  async () => {
                    path = await download(link);
                  },
                  url,
                );
                if (done)
                  push(
                    isPack(path) ? (
                      <PackView source={{ path }} {...scope} />
                    ) : (
                      <InstallForm paths={[path]} {...scope} />
                    ),
                  );
              }}
            />
          )}
          {link.type === "page" && link.kind === "modpack" && url.includes("modrinth.com/") && (
            <OpenPack source={{ project: name, version: link.version }} scope={scope} />
          )}
          {link.type === "page" && link.kind === "modpack" && !url.includes("modrinth.com/") && (
            <Action
              title="Install as New Instance"
              icon={Icon.Plus}
              onAction={() => add("a new instance", () => oneclient("import", "modpack", url))}
            />
          )}
          {link.type === "page" && link.kind !== "modpack" && (
            <InstallIn
              instances={scope.instance ? [scope.instance] : instances}
              install={(i) => (scope.replaces ? swap(scope.replaces, link) : addPackage(i, url))}
              add={add}
            />
          )}
          <Action.OpenInBrowser url={url} />
        </ActionPanel>
      }
    />
  );
}

function useSearch(provider: Provider, query: string, instance?: Instance) {
  const abortable = useRef<AbortController>(null);
  const search = usePromise(
    (query: string, instance?: Instance) => searchProjects(provider, query, instance, abortable.current?.signal),
    [query, instance],
    {
      abortable,
      execute: query.length > 1,
      failureToastOptions: { title: `Could not search ${PROVIDERS[provider]}` },
    },
  );
  return { ...search, title: PROVIDERS[provider] };
}

function candidates(all: Download[], replaces?: Content) {
  const same = (d: Download) => !!replaces?.ids.some((id) => d.contents.ids.includes(id));
  return all
    .filter((d) => !replaces || d.contents.kinds.includes(replaces.kind))
    .sort((a, b) => Number(same(b)) - Number(same(a)));
}

export function Install({ instance, replaces }: { instance?: Instance; replaces?: Content }) {
  const { data, error, isLoading, revalidate } = usePromise(getData, [], { onError: () => {} });
  const install = useInstall();
  const [search, setSearch] = useState("");
  const typed = parseLink(search);
  const scope: Scope = { instance, replaces, onDone: revalidate };
  const link = typed ?? data?.copied;

  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed || replaces ? "" : search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const searches = [useSearch("modrinth", query, instance), useSearch("curseforge", query, instance)];
  const usable = (p: Project) =>
    !!instance || p.content_type === "modpack" || data!.instances.some((i) => fitsProject(p, i));
  const words = search.trim().toLowerCase();
  const found = candidates(data?.downloads ?? [], replaces).filter(
    (d) =>
      !words ||
      [title(d), basename(d.path), ...d.contents.ids, ...d.contents.kinds.map((k) => KIND_TITLES[k])].some((text) =>
        text.toLowerCase().includes(words),
      ),
  );
  const folder = downloadsFolder().replace(homedir(), "~");

  const chooseFiles = (
    <Action.Push
      title="Choose Files…"
      icon={Icon.Finder}
      shortcut={Keyboard.Shortcut.Common.Open}
      target={<ChooseFiles {...scope} />}
    />
  );
  const changeFolder = (
    <Action title="Change Downloads Folder" icon={Icon.Folder} onAction={openExtensionPreferences} />
  );
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const item = (d: Download) => {
    const { kinds, version } = d.contents;
    const [kind] = kinds;
    const simple = kinds.length === 1 && kind !== "datapack" && kind !== "modpack";
    const goal = simple ? (instance ?? bestInstance(d, data!.instances)) : undefined;
    const on = [...new Set(data!.installed.filter((c) => c.hash === d.hash && c.enabled).map((c) => c.instance.name))];
    const done = !replaces && data!.installed.some((c) => c.hash === d.hash && c.enabled && c.instance.id === goal?.id);
    const holding = [...new Set(data!.installed.map((c) => c.instance))]
      .filter((i) => !replaces && (!instance || i.id === instance.id))
      .map((i) => ({
        i,
        builds: data!.installed.filter(
          (c) => c.instance === i && c.hash && (c.hash === d.hash || c.ids.some((id) => d.contents.ids.includes(id))),
        ),
      }))
      .filter(({ builds }) => builds.length);
    const deleteFrom = ({ i, builds }: (typeof holding)[number], menu = false) => {
      const name = new Set(builds.map((c) => c.name)).size > 1 ? `${builds.length} items` : builds[0].name;
      return (
        <Action
          key={i.id}
          title={menu ? i.name : `Delete ${name} from ${i.name}`}
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={async () => {
            await withToast(
              `Deleting ${name} from ${i.name}`,
              `Deleted ${name} from ${i.name}`,
              `Could not delete ${name}`,
              () => inOrder(async () => (await remove(builds, name)) ?? undefined),
              `${d.hash} ${i.id}`,
            );
            revalidate();
          }}
        />
      );
    };
    const run = async () => {
      const [result] = (await install([{ download: d, kind, instance: goal, replaces: replaces && [replaces] }])) ?? [];
      revalidate();
      return result && !result.error;
    };
    const form = (paths: string[], where?: Instance) => (
      <InstallForm paths={paths} instance={where} replaces={replaces} onDone={revalidate} />
    );
    return (
      <List.Item
        key={d.path}
        icon={KIND_ICONS[kind]}
        title={title(d)}
        subtitle={version}
        keywords={[basename(d.path), ...d.contents.ids, ...kinds.map((k) => KIND_TITLES[k])]}
        accessories={[
          ...installedTag(on),
          { text: madeFor(d.contents) || KIND_TITLES[kind] },
          { date: d.created, tooltip: `Created ${d.created.toLocaleString()}` },
        ]}
        actions={
          <ActionPanel>
            {done ? (
              <Action
                title={`${data!.running.includes(goal!.id) ? "Restart" : "Launch"} ${goal!.name}`}
                icon={data!.running.includes(goal!.id) ? Icon.ArrowClockwise : Icon.Play}
                onAction={() => relaunch(goal!)}
              />
            ) : goal ? (
              <Action
                title={replaces ? `Replace ${replaces.name}` : `Install in ${goal.name}`}
                icon={replaces ? Icon.Switch : Icon.Download}
                onAction={run}
              />
            ) : isPack(d.path) ? (
              <OpenPack source={{ path: d.path }} scope={scope} />
            ) : (
              <Action.Push title="Choose Where to Install…" icon={Icon.Download} target={form([d.path], instance)} />
            )}
            <Action.Push
              title="Show Details"
              icon={Icon.Info}
              shortcut={DETAILS}
              target={
                <FileDetails
                  title={title(d)}
                  path={d.path}
                  kinds={kinds}
                  contents={d.contents}
                  place={on.join(", ")}
                  hash={d.hash}
                />
              }
            />
            {goal && !done && (
              <Action
                title="Install and Launch"
                icon={Icon.Play}
                shortcut={shortcut("l")}
                onAction={async () => {
                  if (await run()) await relaunch(goal);
                }}
              />
            )}
            {!replaces && (
              <>
                <Action.Push
                  title="Install in Multiple Instances…"
                  icon={Icon.Layers}
                  shortcut={shortcut("i")}
                  target={form(sameRelease(d, data!.downloads).map((s) => s.path))}
                />
                <Action.Push
                  title="Replace Existing Content…"
                  icon={Icon.Switch}
                  shortcut={shortcut("i", "shift")}
                  target={
                    <ContentList
                      instance={instance}
                      pick={{
                        kinds,
                        title: "Replace This",
                        onPick: async (c) => {
                          await install([
                            { download: d, kind: c.kind, instance: c.instance, world: c.world, replaces: [c] },
                          ]);
                          revalidate();
                        },
                      }}
                    />
                  }
                />
              </>
            )}
            {holding.length > 1 ? (
              <ActionPanel.Submenu title="Delete from Instance…" icon={Icon.Trash}>
                {holding.map((h) => deleteFrom(h, true))}
              </ActionPanel.Submenu>
            ) : (
              holding.map((h) => deleteFrom(h))
            )}
            <ActionPanel.Section>
              <Action.ShowInFinder path={d.path} />
              <Action.Trash
                title="Move Download to Trash"
                paths={d.path}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onTrash={revalidate}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              {chooseFiles}
              {changeFolder}
              {refresh}
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading || (query.length > 1 && searches.some((s) => s.isLoading))}
      navigationTitle={replaces ? `Replace ${replaces.name}` : instance && `Install in ${instance.name}`}
      filtering={false}
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder={
        replaces ? "Search downloads or paste a link" : "Search downloads, Modrinth and CurseForge, or paste a link"
      }
    >
      {error ? (
        <OneClientError error={error} retry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Download}
          title={
            data?.problem
              ? "Could Not Read Your Downloads"
              : looksLikeLink(search)
                ? "Link Not Supported"
                : "Nothing to Install"
          }
          description={
            data?.problem ??
            (looksLikeLink(search)
              ? "Paste a Modrinth or CurseForge page, or a direct https link to a file. GitHub links do not work."
              : `No mods, packs or shaders in ${folder}. Type to search Modrinth and CurseForge.`)
          }
          actions={
            <ActionPanel>
              {chooseFiles}
              {changeFolder}
              {refresh}
            </ActionPanel>
          }
        />
      )}
      {data && link && (typed || !words) && (
        <List.Section title={typed ? "Link" : "Copied Link"}>
          <LinkItem link={link} instances={data.instances} scope={scope} />
        </List.Section>
      )}
      {!typed && (
        <List.Section title="Your Downloads" subtitle={folder}>
          {found.map(item)}
        </List.Section>
      )}
      {!typed &&
        data &&
        query.length > 1 &&
        searches.map(({ title, data: projects }) => (
          <List.Section key={title} title={title}>
            {projects?.filter(usable).map((p) => (
              <ProjectItem key={p.id} project={p} instances={data.instances} installed={data.installed} scope={scope} />
            ))}
          </List.Section>
        ))}
    </List>
  );
}

export default function InstallContent() {
  return <Install />;
}
