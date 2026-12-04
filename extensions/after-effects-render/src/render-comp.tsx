import {
  Action,
  ActionPanel,
  Form,
  Icon,
  LocalStorage,
  LaunchType,
  Toast,
  environment,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useMemo, useState } from "react";

import { compDetails, groupComps, isNameUnique, queueLines, readProject, versionProblem } from "./lib/aep";
import { appLabel, findAfterEffects } from "./lib/after-effects";
import { startRender } from "./lib/runner";
import { RenderView } from "./render-view";

const QUEUE = "queue";
const TYPED = "typed";

const LAST_OUTPUT = "last-output-folder";
const LAST_APP = "last-aerender";

const WASM = join(environment.assetsPath, "aep_facts_bg.wasm");

function checkProject(file: string | undefined) {
  if (!file) return "Pick a project";
  if (!/\.aepx?$/i.test(file)) return "That isn't an After Effects project (.aep or .aepx)";
  if (!existsSync(file)) return "Can't find that file anymore";
  return undefined;
}

const isFolder = (path: string | undefined) => {
  try {
    return !!path && statSync(path).isDirectory();
  } catch {
    return false;
  }
};

export default function RenderComp() {
  const { push } = useNavigation();
  const { data: apps = [], isLoading: loadingApps } = usePromise(findAfterEffects);

  // Everything is kept in state, because Raycast can drop a file picker's value from the submitted
  // values when fields appear or disappear around it.
  const [project, setProject] = useState<string>();
  // What you picked in the Render dropdown. Until you pick, it's the project's default (see below).
  const [picked, setPicked] = useState<string>();
  const [output, setOutput] = useState<string>();
  const [typedComp, setTypedComp] = useState("");
  const [appPath, setAppPath] = useState<string>();
  const [projectError, setProjectError] = useState<string>();
  const [compError, setCompError] = useState<string>();
  const [outputError, setOutputError] = useState<string>();

  // The output folder and After Effects you used last.
  useEffect(() => {
    LocalStorage.getItem<string>(LAST_OUTPUT).then((saved) => {
      if (saved && isFolder(saved)) setOutput((current) => current ?? saved);
    });
  }, []);
  useEffect(() => {
    if (apps.length === 0 || appPath) return;
    LocalStorage.getItem<string>(LAST_APP).then((saved) => {
      setAppPath(
        (current) => current ?? apps.find((a) => a.aerenderPath === saved)?.aerenderPath ?? apps[0].aerenderPath,
      );
    });
  }, [apps]);

  // null when the project can't be read (an .aepx, or something aep-facts doesn't understand): type the comp instead.
  const info = useMemo(() => (project && !checkProject(project) ? readProject(project, WASM) : undefined), [project]);
  const groups = useMemo(() => (info ? groupComps(info.comps) : []), [info]);
  const app = apps.find((a) => a.aerenderPath === appPath) ?? apps[0];
  const appError = info && app ? versionProblem(info, app.major, app.name) : null;
  // A new project starts on its longest top-level comp, the likely final render.
  const firstComp = groups[0]?.comps[0];
  const target = picked ?? (firstComp ? String(firstComp.id) : info === null ? TYPED : QUEUE);
  const renderingComp = target !== QUEUE;
  // The queue is offered when it has something in it, or when the project couldn't be read to tell.
  const showQueue = info === null || target === QUEUE || (info?.renderQueue.length ?? 0) > 0;

  async function submit() {
    const problem = checkProject(project);
    if (problem || !project) return setProjectError(problem);
    if (!app || appError) return;

    let comp: string | undefined;
    let outputDir: string | undefined;
    if (renderingComp) {
      comp = target === TYPED ? typedComp.trim() : info?.comps.find((c) => String(c.id) === target)?.name;
      if (!comp) return setCompError("Type the comp's name, exactly as it is in After Effects");
      if (info && target !== TYPED && !isNameUnique(info.comps, comp)) {
        return setCompError(`More than one comp is named "${comp}". aerender picks comps by name, so rename one.`);
      }
      outputDir = output;
      if (!isFolder(outputDir)) return setOutputError("Pick a folder for the render");
      await LocalStorage.setItem(LAST_OUTPUT, outputDir!);
    }
    await LocalStorage.setItem(LAST_APP, app.aerenderPath);

    const render = startRender(environment.supportPath, {
      projectPath: project,
      aerenderPath: app.aerenderPath,
      appName: app.name,
      comp,
      outputDir,
    });
    // Wakes the background check so it's watching this render. Raycast keeps background commands off
    // until they've been run once; this may count as that run. If it fails, nothing else depends on it.
    launchCommand({ name: "check-renders", type: LaunchType.Background }).catch(() => undefined);
    await showToast({ style: Toast.Style.Success, title: "Render started", message: "You can close Raycast" });
    push(<RenderView id={render.id} />);
  }

  if (!loadingApps && apps.length === 0) {
    return (
      <Form>
        <Form.Description
          title="No After Effects found"
          text="This looks for aerender in each Adobe After Effects folder in Applications. Install After Effects, then open this again."
        />
      </Form>
    );
  }

  const queue = info ? queueLines(info.renderQueue) : [];
  const about = info
    ? [info.savedWith && `Saved with After Effects ${info.savedWith}${info.beta ? " Beta" : ""}`, info.format]
        .filter(Boolean)
        .join(" · ")
    : "";

  // Raycast shows a description as one paragraph, so this stays short and line-free.
  const saveFirst = "aerender reads the project as last saved, so save it first.";
  const note = renderingComp
    ? `Renders with your default render settings and output module, named after the comp. ${saveFirst}`
    : queue.length > 0
      ? `Renders ${queue.join(", ")}. ${saveFirst}`
      : `Renders everything in the render queue, going where you set it to. ${saveFirst}`;

  return (
    <Form
      isLoading={loadingApps}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Render" icon={Icon.Play} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="project"
        title="Project"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        value={project ? [project] : []}
        error={projectError}
        info={about || undefined}
        onChange={(files) => {
          setProject(files[0]);
          setPicked(undefined);
          setTypedComp("");
          setCompError(undefined);
          setProjectError(files.length ? checkProject(files[0]) : undefined);
        }}
      />

      {project && !projectError && (
        <Form.Dropdown
          id="target"
          placeholder="Search comps"
          title="Render"
          value={target}
          error={target === TYPED ? undefined : compError}
          onChange={(value) => {
            setPicked(value);
            setCompError(undefined);
          }}
          info="Pick a comp to render it on its own, or render everything in the project's render queue."
        >
          {info === null && <Form.Dropdown.Item value={TYPED} title="One comp, by name" icon={Icon.Text} />}
          {groups.map((group) => (
            <Form.Dropdown.Section key={group.title} title={group.title}>
              {group.comps.map((comp) => (
                <Form.Dropdown.Item
                  key={comp.id}
                  value={String(comp.id)}
                  title={`${comp.name}  ·  ${compDetails(comp)}`}
                  keywords={[comp.name, comp.folder]}
                  icon={Icon.Video}
                />
              ))}
            </Form.Dropdown.Section>
          ))}
          {showQueue && (
            <Form.Dropdown.Section title="Render Queue">
              <Form.Dropdown.Item value={QUEUE} title="Everything in the render queue, as saved" icon={Icon.List} />
            </Form.Dropdown.Section>
          )}
        </Form.Dropdown>
      )}

      {target === TYPED && (
        <Form.TextField
          id="typedComp"
          title="Comp"
          placeholder="00 Main"
          value={typedComp}
          error={compError}
          onChange={(text) => {
            setTypedComp(text);
            setCompError(undefined);
          }}
          info="The comps couldn't be read from this project, so type the name exactly as it is in After Effects."
        />
      )}

      {renderingComp && (
        <Form.FilePicker
          id="output"
          title="Output Folder"
          allowMultipleSelection={false}
          canChooseDirectories
          canChooseFiles={false}
          value={output ? [output] : []}
          error={outputError}
          onChange={(folders) => {
            setOutput(folders[0]);
            setOutputError(undefined);
          }}
        />
      )}

      {app && (
        <Form.Dropdown
          id="aerender"
          placeholder="Search versions"
          title="After Effects"
          value={app.aerenderPath}
          error={appError ?? undefined}
          onChange={setAppPath}
        >
          {apps.map((a) => (
            <Form.Dropdown.Item key={a.aerenderPath} value={a.aerenderPath} title={appLabel(a)} />
          ))}
        </Form.Dropdown>
      )}

      {project && !projectError && <Form.Description title="Note" text={note} />}
    </Form>
  );
}
