import {
  Action,
  ActionPanel,
  Form,
  Icon,
  open,
  showHUD,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { useState } from "react";
import { recordOperation } from "../lib/actions/flows";
import { conflictHandlers } from "../lib/create-flow";
import { showFailure } from "../lib/feedback";
import { fingerprint } from "../lib/filesystem/stat";
import { assertWritableFolder } from "../lib/finder/context";
import type { Preferences } from "../lib/prefs";
import { captureFolder, createProject, createScaffoldStore, SCAFFOLD_LIMITS } from "../lib/scaffold/engine";
import { formatScaffoldText, parseScaffoldText, SCAFFOLD_TEXT_EXAMPLE } from "../lib/scaffold/text";
import { randomUUID } from "node:crypto";
import type { Scaffold } from "../lib/scaffold/types";
import { which } from "../lib/shell/which";
import { raycastStorage } from "../lib/storage/kv";
import { validateFileName } from "../lib/validation/filename";

export function ProjectForm({ scaffold, dir, prefs }: { scaffold: Scaffold; dir: string; prefs: Preferences }) {
  const git = usePromise(() => which("git", prefs.executablePaths));
  const [nameError, setNameError] = useState<string | undefined>();

  async function submit(values: { name: string; folder: string[]; git: boolean }) {
    const check = validateFileName(values.name);
    if (!check.ok) {
      setNameError(check.reason);
      return;
    }
    const parent = values.folder[0] ?? dir;
    const toast = await showToast({ style: Toast.Style.Animated, title: `Creating ${check.name}…` });
    try {
      await assertWritableFolder(parent);
      const made = await createProject(parent, check.name, scaffold, conflictHandlers(prefs), {
        git: values.git ? git.data : undefined,
      });
      await toast.hide();
      if (made.result.status === "skipped") {
        await showHUD(`Skipped: “${check.name}” already exists`);
        return;
      }
      const print = await fingerprint(made.result.path, { tree: true });
      if (print) {
        await recordOperation(prefs, "scaffold", `Created project ${basename(made.result.path)}`, [
          { path: made.result.path, fingerprint: print },
        ]);
      }
      if (prefs.defaultEditor && (prefs.afterCreate === "open" || prefs.afterCreate === "both")) {
        await open(made.result.path, prefs.defaultEditor);
      }
      if (prefs.afterCreate !== "none") {
        await showInFinder(made.result.path);
      }
      await showHUD(`Created “${basename(made.result.path)}”${made.gitInitialized ? " with git" : ""}`);
    } catch (error) {
      await toast.hide();
      await showFailure(error);
    }
  }

  return (
    <Form
      navigationTitle={`New ${scaffold.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Project" icon={Icon.Hammer} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Template" text={`${scaffold.name}: ${scaffold.description}`} />
      <Form.TextField
        id="name"
        title="Project Name"
        placeholder="my-project"
        error={nameError}
        onChange={() => setNameError(undefined)}
      />
      <Form.FilePicker
        id="folder"
        title="Create In"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        defaultValue={[dir]}
      />
      <Form.Checkbox
        id="git"
        label={git.data ? "Initialise a git repository" : "Initialise a git repository (git not found)"}
        defaultValue={Boolean(scaffold.git)}
      />
      <Form.Description text="{{project}}, {{slug}}, {{module}}, {{date}} and {{year}} in the template are filled in from the project name." />
    </Form>
  );
}

export function SaveScaffoldForm({ dir, onSaved }: { dir?: string; onSaved?: () => void }) {
  const { pop } = useNavigation();
  async function submit(values: { name: string; replaceName: boolean; folder?: string[] }) {
    const source = dir ?? values.folder?.[0];
    if (!source) {
      await showToast({ style: Toast.Style.Failure, title: "Choose a folder" });
      return;
    }
    try {
      const { scaffold, skipped } = await captureFolder(source, values.name, values.replaceName);
      await createScaffoldStore(raycastStorage).update((list) => [...list, scaffold]);
      onSaved?.();
      await showToast({
        style: Toast.Style.Success,
        title: `Saved “${scaffold.name}”`,
        message: `${scaffold.files.length} files${skipped.length > 0 ? `, ${skipped.length} left out (${skipped.slice(0, 3).join(", ")}${skipped.length > 3 ? "…" : ""})` : ""}`,
      });
      pop();
    } catch (error) {
      await showFailure(error);
    }
  }
  return (
    <Form
      navigationTitle="Save as Project Template"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Template" icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      {dir ? (
        <Form.Description title="Folder" text={dir} />
      ) : (
        <Form.FilePicker
          id="folder"
          title="Folder"
          allowMultipleSelection={false}
          canChooseDirectories
          canChooseFiles={false}
        />
      )}
      <Form.TextField
        id="name"
        title="Template Name"
        defaultValue={dir ? basename(dir) : ""}
        placeholder="My Project Template"
      />
      <Form.Checkbox id="replaceName" label="Replace the folder's name with the new project's name" defaultValue />
      <Form.Description text="Text files up to 1 MB are saved (500 files, 5 MB in all). .git, node_modules, build output, symlinks and binary files are left out." />
    </Form>
  );
}

/** Write or edit a project template as text: "--- path" starts each file. */
export function ScaffoldEditorForm({ initial, onSaved }: { initial?: Scaffold; onSaved?: () => void }) {
  const { pop } = useNavigation();
  const [errors, setErrors] = useState<{ name?: string; files?: string }>({});
  const editing = initial && !initial.builtIn;

  async function submit(values: { name: string; description: string; git: boolean; files: string }) {
    const name = values.name.trim();
    if (!name) {
      setErrors({ name: "Give it a name" });
      return;
    }
    let parsed;
    try {
      parsed = parseScaffoldText(values.files);
    } catch (error) {
      setErrors({ files: (error as Error).message });
      return;
    }
    if (parsed.files.length > SCAFFOLD_LIMITS.files || Buffer.byteLength(values.files) > SCAFFOLD_LIMITS.totalBytes) {
      setErrors({ files: "Up to 500 files and 5 MB in total" });
      return;
    }
    const scaffold: Scaffold = {
      id: editing ? initial.id : `scaffold-${randomUUID()}`,
      name: name.slice(0, 60),
      description: values.description.trim().slice(0, 120) || `${parsed.files.length} files`,
      files: parsed.files,
      folders: parsed.folders,
      ...(values.git ? { git: true } : {}),
    };
    await createScaffoldStore(raycastStorage).update((list) =>
      list.some((s) => s.id === scaffold.id)
        ? list.map((s) => (s.id === scaffold.id ? scaffold : s))
        : [...list, scaffold],
    );
    onSaved?.();
    await showHUD(`Saved project template “${scaffold.name}”`);
    pop();
  }

  return (
    <Form
      navigationTitle={editing ? "Edit Project Template" : "New Project Template"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Template" icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        defaultValue={initial ? (editing ? initial.name : `My ${initial.name}`) : ""}
        placeholder="My Web App"
        error={errors.name}
        onChange={() => setErrors((e) => ({ ...e, name: undefined }))}
      />
      <Form.TextField
        id="description"
        title="Description"
        defaultValue={initial?.description ?? ""}
        placeholder="Optional"
      />
      <Form.Checkbox id="git" label="Suggest git init" defaultValue={initial?.git ?? false} />
      <Form.TextArea
        placeholder={"src/index.ts\nREADME.md"}
        id="files"
        title="Files"
        enableMarkdown={false}
        defaultValue={initial ? formatScaffoldText(initial.files, initial.folders) : SCAFFOLD_TEXT_EXAMPLE}
        error={errors.files}
        onChange={() => setErrors((e) => ({ ...e, files: undefined }))}
        info={
          'Start each file with "--- path/to/file". Add " +x" to make it executable. End a path with "/" for an empty folder. Use {{project}}, {{slug}}, {{module}}, {{date}} and {{year}}.'
        }
      />
    </Form>
  );
}
