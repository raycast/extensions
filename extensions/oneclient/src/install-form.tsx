import { Action, ActionPanel, Detail, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { fit, madeFor } from "./compat";
import { Download, readDownload, title } from "./downloads";
import { confirmInstall, installAll, Job, Result, target } from "./installer";
import { getInstances, Instance } from "./instances";
import { Kind, KIND_TITLES } from "./jar";
import { safeMarkdown } from "./markdown";
import { errorDetails } from "./oneclient";
import { useInstall } from "./install-warning";
import { offerRestart, relaunch } from "./launch";
import { Content, getContent, getWorlds, inOrder } from "./packages";
import { withToast } from "./toast";

const NEW = "new";

export function Results({ results }: { results: Result[] }) {
  const rows = results.map(({ job, error }) => {
    const cells = [title(job.download), target(job), error ?? "Installed"];
    return `| ${error ? "❌" : "✅"} | ${cells.map(safeMarkdown).join(" | ")} |`;
  });
  const ready = results.flatMap(({ job, error }) => (error || !job.instance ? [] : [job.instance]));
  return (
    <Detail
      markdown={["# Results", "", "| | File | Instance | |", "|---|---|---|---|", ...rows].join("\n")}
      actions={
        <ActionPanel>
          {ready.length > 0 && (
            <ActionPanel.Submenu title="Launch…" icon={Icon.Play}>
              {[...new Map(ready.map((i) => [i.id, i])).values()].map((i) => (
                <Action key={i.id} title={i.name} icon={Icon.Play} onAction={() => relaunch(i)} />
              ))}
            </ActionPanel.Submenu>
          )}
        </ActionPanel>
      }
    />
  );
}

let installing = false;

export async function runInstall(jobs: Job[]): Promise<Result[] | undefined> {
  if (installing) {
    await showToast({ style: Toast.Style.Failure, title: "Another install is still running" });
    return undefined;
  }
  installing = true;
  let results: Result[] = [];
  const what = jobs.length === 1 ? title(jobs[0].download) : `${jobs.length} files`;
  try {
    await withToast(`Installing ${what}`, `Installed ${what}`, `Could not install ${what}`, (toast) =>
      inOrder(async () => {
        const targets = [...new Map(jobs.flatMap((j) => (j.instance ? [[j.instance.id, j.instance]] : []))).values()];
        const installed = targets.length ? await getContent(targets) : [];
        if (!(await confirmInstall(jobs, installed))) return false;
        results = await installAll(jobs, installed);
        const failed = results.filter((r) => r.error);
        if (failed.length === 1 && jobs.length === 1) throw new Error(failed[0].error);
        if (failed.length) throw new Error(`${failed.length} of ${jobs.length} failed`);
        return [jobs.length === 1 && target(jobs[0]), await offerRestart(toast, targets)].filter(Boolean).join(" · ");
      }),
    );
  } finally {
    installing = false;
  }
  return results.length ? results : undefined;
}

export const bestInstance = ({ contents }: Download, instances: Instance[]) =>
  instances.find((instance) => fit(contents, instance) === "yes");

interface Props {
  paths: string[];
  instance?: Instance;
  replaces?: Content;
  onDone?: () => void;
}

async function getData(paths: string[]) {
  const instances = await getInstances();
  const [files, worlds] = await Promise.all([
    Promise.all(
      paths.map((path) =>
        readDownload(path).then(
          (download) => ({ path, download, error: undefined }),
          (error: Error) => ({ path, download: undefined, error: error.message }),
        ),
      ),
    ),
    getWorlds(instances),
  ]);
  return { instances, files, worlds: worlds.filter((c) => c.kind === "world") };
}

export function InstallForm({ paths, instance, replaces, onDone }: Props) {
  const { data, error, isLoading } = usePromise(getData, [paths], { onError: () => {} });
  const { pop, push } = useNavigation();
  const install = useInstall();
  const [kinds, setKinds] = useState<Record<string, Kind>>({});
  const [chosen, setChosen] = useState<Record<string, string[] | undefined>>({});
  const submitted = useRef(false);

  const usable = data?.files.flatMap((f) => (f.download?.contents.kinds.length ? [f.download] : [])) ?? [];
  const kindOf = (d: Download) =>
    kinds[d.path] ?? (replaces && d.contents.kinds.includes(replaces.kind) ? replaces.kind : d.contents.kinds[0]);

  const options = (d: Download) => {
    if (!data) return [];
    const kind = kindOf(d);
    if (kind === "datapack" && !replaces?.hash) {
      const first = replaces?.instance.id ?? instance?.id;
      const paths = [...new Set(data.worlds.map((w) => w.path))];
      return paths.map((path) => {
        const same = data.worlds.filter((w) => w.path === path);
        const w = same.find((o) => o.instance.id === first) ?? same[0];
        return {
          value: `${w.instance.folder_name}/${w.world}`,
          title: `${same.map((o) => o.instance.name).join(", ")} · ${w.world}`,
          icon: Icon.Globe,
          job: { download: d, kind, instance: w.instance, world: w.world },
        };
      });
    }
    const all = data.instances.map((i) => {
      const fits = fit({ ...d.contents, kinds: [kind] }, i);
      return {
        value: i.folder_name,
        title: i.name,
        icon: fits === "yes" ? Icon.CheckCircle : fits === "no" ? Icon.Warning : Icon.QuestionMarkCircle,
        job: { download: d, kind, instance: i },
      };
    });
    return kind === "modpack"
      ? [{ value: NEW, title: "New Instance", icon: Icon.Plus, job: { download: d, kind } }, ...all]
      : all;
  };

  const targets = (d: Download) => {
    const picked = chosen[d.path];
    if (picked) return picked;
    const kind = kindOf(d);
    if (kind === "modpack") return [NEW];
    if (kind === "datapack" && !replaces?.hash) {
      return replaces?.world ? [`${replaces.instance.folder_name}/${replaces.world}`] : [];
    }
    const best = instance ?? (data && bestInstance(d, data.instances));
    return best ? [best.folder_name] : [];
  };

  const submit = async (values: Form.Values) => {
    if (submitted.current) return;
    const other = replaces && usable.find((d) => kindOf(d) !== replaces.kind);
    if (other) {
      const wanted = KIND_TITLES[replaces.kind].toLowerCase();
      await showToast({ style: Toast.Style.Failure, title: `${title(other)} is not a ${wanted}` });
      return;
    }
    const jobs: Job[] = usable.flatMap((d, i) =>
      options(d)
        .filter((o) => (values[`targets-${i}`] as string[]).includes(o.value))
        .map(({ job }: { job: Job }): Job => ({
          ...job,
          replaces: replaces && replaces.instance.id === job.instance?.id ? [replaces] : undefined,
        })),
    );
    const clash = findClash(jobs);
    if (!jobs.length || clash) {
      await showToast({ style: Toast.Style.Failure, title: clash ?? "Choose where to install" });
      return;
    }
    submitted.current = true;
    const results = await install(jobs).finally(() => (submitted.current = false));
    if (!results) return;
    onDone?.();
    if (jobs.length > 1) push(<Results results={results} />);
    else if (!results[0].error) pop();
  };

  if (error) {
    const { title, description } = errorDetails(error);
    return <Detail markdown={`# ${title}\n\n${description}`} />;
  }
  return (
    <Form
      isLoading={isLoading}
      navigationTitle={replaces ? `Replace ${replaces.name}` : "Install Content"}
      actions={
        <ActionPanel>
          {usable.length > 0 && <Action.SubmitForm title="Install" icon={Icon.Download} onSubmit={submit} />}
        </ActionPanel>
      }
    >
      {data?.files
        .filter((f) => !f.download?.contents.kinds.length)
        .map(({ path, download, error }) => (
          <Form.Description
            key={path}
            title={path.split(/[\\/]/).pop()}
            text={`Can't be installed. ${error ?? download?.contents.problem}.`}
          />
        ))}
      {usable.flatMap((d, i) => {
        const { kinds: works, version } = d.contents;
        const about = [KIND_TITLES[kindOf(d)], version, madeFor(d.contents) && `for ${madeFor(d.contents)}`];
        const all = options(d);
        return [
          <Form.Description key={`about-${i}`} title={title(d)} text={about.filter(Boolean).join(" ")} />,
          works.length > 1 && (
            <Form.Dropdown
              key={`kind-${i}`}
              id={`kind-${i}`}
              title="Install As"
              value={kindOf(d)}
              onChange={(kind) => {
                if (kind === kindOf(d)) return;
                setKinds((k) => ({ ...k, [d.path]: kind as Kind }));
                setChosen((c) => ({ ...c, [d.path]: undefined }));
              }}
            >
              {works.map((kind) => (
                <Form.Dropdown.Item key={kind} value={kind} title={KIND_TITLES[kind]} />
              ))}
            </Form.Dropdown>
          ),
          <Form.TagPicker
            key={`targets-${i}`}
            id={`targets-${i}`}
            title="Install In"
            placeholder={all.length ? undefined : "No worlds yet"}
            value={targets(d).filter((t) => all.some((o) => o.value === t))}
            onChange={(value) => setChosen((c) => ({ ...c, [d.path]: value }))}
          >
            {all.map((o) => (
              <Form.TagPicker.Item key={o.value} value={o.value} title={o.title} icon={o.icon} />
            ))}
          </Form.TagPicker>,
        ];
      })}
    </Form>
  );
}

export function findClash(jobs: Job[]) {
  for (const [i, a] of jobs.entries()) {
    for (const b of jobs.slice(i + 1)) {
      const same = a.instance && a.instance.id === b.instance?.id && a.download.hash !== b.download.hash;
      if (same && a.download.contents.ids.some((id) => b.download.contents.ids.includes(id))) {
        return `Pick one version of ${title(a.download)} for ${a.instance!.name}`;
      }
    }
  }
  return undefined;
}
