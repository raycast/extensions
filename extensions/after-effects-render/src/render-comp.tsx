import {
  Action,
  ActionPanel,
  Form,
  Icon,
  LaunchType,
  Toast,
  environment,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, useLocalStorage, usePromise } from "@raycast/utils";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useMemo } from "react";

import { compDetails, groupComps, isNameUnique, queueLines, readProject, versionProblem } from "./lib/aep";
import { appLabel, findAfterEffects } from "./lib/after-effects";
import { startRender } from "./lib/runner";
import { RenderView } from "./render-view";

const QUEUE = "queue";
const TYPED = "typed";

const WASM = join(environment.assetsPath, "aep_facts_bg.wasm");

type Values = {
  project: string[];
  /** A comp id, QUEUE or TYPED. Empty until you pick, which means the project's default. */
  target: string;
  typedComp: string;
  output: string[];
  aerender: string;
};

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
  // The output folder and After Effects you used last.
  const { value: lastOutput, setValue: saveOutput } = useLocalStorage<string>("last-output-folder");
  const { value: lastApp, setValue: saveApp } = useLocalStorage<string>("last-aerender");

  // Checks run in onSubmit against these values rather than through `validation`: Raycast can drop a
  // file picker's value from the values it submits when fields appear or disappear around it, and
  // `validation` checks those submitted values.
  const { handleSubmit, itemProps, values, setValue, setValidationError } = useForm<Values>({
    initialValues: { project: [], target: "", typedComp: "", output: [], aerender: "" },
    onSubmit: () => submit(),
  });

  useEffect(() => {
    if (lastOutput && isFolder(lastOutput)) setValue("output", (current) => (current?.length ? current : [lastOutput]));
  }, [lastOutput]);

  const project = values.project?.[0];
  const projectProblem = project ? checkProject(project) : undefined;
  // null when the project can't be read (an .aepx, or something aep-facts doesn't understand): type the comp instead.
  const info = useMemo(() => (project && !projectProblem ? readProject(project, WASM) : undefined), [project]);
  const groups = useMemo(() => (info ? groupComps(info.comps) : []), [info]);

  // The After Effects you picked, else the one you used last, else the newest.
  const app =
    apps.find((a) => a.aerenderPath === values.aerender) ?? apps.find((a) => a.aerenderPath === lastApp) ?? apps[0];
  const appError = info && app ? versionProblem(info, app.major, app.name) : null;
  // A new project starts on its longest top-level comp, the likely final render.
  const firstComp = groups[0]?.comps[0];
  const target = values.target || (firstComp ? String(firstComp.id) : info === null ? TYPED : QUEUE);
  const renderingComp = target !== QUEUE;
  // The queue is offered when it has something in it, or when the project couldn't be read to tell.
  const showQueue = info === null || target === QUEUE || (info?.renderQueue.length ?? 0) > 0;

  async function submit(): Promise<boolean> {
    const problem = checkProject(project);
    if (problem || !project) {
      setValidationError("project", problem);
      return false;
    }
    if (!app || appError) return false;

    let comp: string | undefined;
    let outputDir: string | undefined;
    if (renderingComp) {
      comp = target === TYPED ? values.typedComp.trim() : info?.comps.find((c) => String(c.id) === target)?.name;
      if (!comp) {
        setValidationError(
          target === TYPED ? "typedComp" : "target",
          "Type the comp's name, exactly as it is in After Effects",
        );
        return false;
      }
      if (info && target !== TYPED && !isNameUnique(info.comps, comp)) {
        setValidationError(
          "target",
          `More than one comp is named "${comp}". aerender picks comps by name, so rename one.`,
        );
        return false;
      }
      outputDir = values.output?.[0];
      if (!isFolder(outputDir)) {
        setValidationError("output", "Pick a folder for the render");
        return false;
      }
    }

    let id: string;
    try {
      id = startRender(environment.supportPath, {
        projectPath: project,
        aerenderPath: app.aerenderPath,
        appName: app.name,
        comp,
        outputDir,
      }).id;
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't start the render" });
      return false;
    }

    // Remembered only once the render has started.
    if (outputDir) await saveOutput(outputDir);
    await saveApp(app.aerenderPath);
    // Wakes the background check so it's watching this render. Raycast keeps background commands off
    // until they've been run once, and this may count as that run. It's best effort: Check Renders also
    // runs on its own schedule, so a failure here only means the notice may come a little later.
    launchCommand({ name: "check-renders", type: LaunchType.Background }).catch(() => undefined);
    await showToast({ style: Toast.Style.Success, title: "Render started", message: "You can close Raycast" });
    push(<RenderView id={id} />);
    return true;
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
          <Action.SubmitForm title="Start Render" icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        {...itemProps.project}
        title="Project"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        error={itemProps.project.error ?? projectProblem}
        info={about || undefined}
        onChange={(files) => {
          itemProps.project.onChange?.(files);
          // A new project starts over on its own default comp.
          setValue("target", "");
          setValue("typedComp", "");
          setValidationError("target", undefined);
        }}
      />

      {project && !projectProblem && (
        <Form.Dropdown
          {...itemProps.target}
          placeholder="Search comps"
          title="Render"
          value={target}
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
          {...itemProps.typedComp}
          title="Comp"
          placeholder="00 Main"
          info="The comps couldn't be read from this project, so type the name exactly as it is in After Effects."
        />
      )}

      {renderingComp && (
        <Form.FilePicker
          {...itemProps.output}
          title="Output Folder"
          allowMultipleSelection={false}
          canChooseDirectories
          canChooseFiles={false}
        />
      )}

      {app && (
        <Form.Dropdown
          {...itemProps.aerender}
          placeholder="Search versions"
          title="After Effects"
          value={app.aerenderPath}
          error={appError ?? itemProps.aerender.error}
        >
          {apps.map((a) => (
            <Form.Dropdown.Item key={a.aerenderPath} value={a.aerenderPath} title={appLabel(a)} />
          ))}
        </Form.Dropdown>
      )}

      {project && !projectProblem && <Form.Description title="Note" text={note} />}
    </Form>
  );
}
