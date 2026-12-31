import {
  Action,
  ActionPanel,
  confirmAlert,
  environment,
  Form,
  Icon,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { mkdir } from "node:fs/promises";
import { Fragment, useEffect, useState } from "react";
import { CATALOG_VERSION, type Group } from "./catalog.ts";
import { loadCatalog } from "./installed.ts";
import { allOff, diff, groupIsOff, isStale, readStates, reconcile, recordApply, restored } from "./plan.ts";
import type { Saved, States } from "./plan.ts";
import { buildPatch, type Header, readSettings, type Settings, writePatch } from "./rayconfig.ts";
import { latestExports, loadRecord, PATCH_PATH, rememberFolder, saveRecord } from "./storage.ts";

const FRESH_MINUTES = 10;

type Mode = "off" | "choose" | "restore";
type Loaded = { catalog: Group[]; header: Header; settings: Settings; states: States; record: Saved };

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** Importing writes the export's general settings back, so an old export would undo newer changes. */
async function confirmAge(header: Header, record: Saved): Promise<boolean> {
  const minutes = Math.round((Date.now() - Date.parse(header.exportedAt)) / 60_000);
  const stale = isStale(record, header.exportedAt);
  if (!stale && minutes <= FRESH_MINUTES) return true;
  return confirmAlert({
    title: stale ? "This export is older than your last change" : `This export is ${minutes} minutes old`,
    message:
      "Raycast settings changed since then, such as the global hotkey or window mode, would go back to their old values. A new export is safer.",
    primaryAction: { title: "Use It Anyway" },
  });
}

/** Writes the settings file and opens Raycast's import screen, where the user confirms. */
async function apply({ header, settings, states, record }: Loaded, target: States, nothing: string) {
  const changes = diff(states, target);
  if (Object.keys(changes).length === 0) {
    await showToast({ title: nothing });
    return;
  }
  try {
    const appliedAt = new Date().toISOString();
    await mkdir(environment.supportPath, { recursive: true });
    await writePatch(PATCH_PATH, header, buildPatch(settings, changes), appliedAt);
    await saveRecord(recordApply(record, changes, appliedAt));
    await open(PATCH_PATH, "com.raycast.macos");
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "Nothing was changed", message: message(error) });
  }
}

function ChooseForm(loaded: Loaded) {
  const [wanted, setWanted] = useState(loaded.states);
  return (
    <Form
      navigationTitle="Choose Pro Commands"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Apply Changes"
            icon={Icon.Check}
            onSubmit={() => apply(loaded, wanted, "Nothing to change")}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Checked commands show up in Raycast search. Uncheck the ones you want to hide." />
      {loaded.catalog.map((group) => (
        <Fragment key={group.extensionId}>
          <Form.Separator />
          {group.items
            // An extension that is off hides all of its commands, so their own switches have no effect.
            .filter((item) => item.kind === "extension" || !groupIsOff(group, wanted))
            .map((item, index) => (
              <Form.Checkbox
                key={item.id}
                id={item.id}
                title={index === 0 ? group.title : undefined}
                label={item.title}
                info={item.note}
                value={wanted[item.id]}
                onChange={(on) => setWanted((current) => ({ ...current, [item.id]: on }))}
              />
            ))}
        </Fragment>
      ))}
    </Form>
  );
}

export default function Command() {
  const { push } = useNavigation();
  const [files, setFiles] = useState<string[]>();

  useEffect(() => {
    latestExports().then((found) => setFiles((current) => current ?? found.slice(0, 1)));
  }, []);

  async function submit(values: { file: string[]; password: string; mode: Mode }) {
    const file = values.file[0];
    if (!file) {
      await showToast({ style: Toast.Style.Failure, title: "Choose an export file first" });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Reading export" });
    try {
      const { header, settings } = await readSettings(file, values.password);
      const saved = await loadRecord();
      await toast.hide();
      if (!(await confirmAge(header, saved))) return;
      const catalog = await loadCatalog();
      const states = readStates(catalog, settings);
      const record = reconcile(saved, states, header.exportedAt);
      await saveRecord(record);
      await rememberFolder(file);
      const loaded = { catalog, header, settings, states, record };
      if (values.mode === "choose") push(<ChooseForm {...loaded} />);
      else if (values.mode === "restore") await apply(loaded, restored(states, record.managed), "Nothing to restore");
      else await apply(loaded, allOff(catalog, states), "All Pro commands are already off");
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not read the export";
      toast.message = message(error);
      await toast.show();
    }
  }

  return (
    <Form
      isLoading={files === undefined}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Continue" icon={Icon.ArrowRight} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Run Export Settings & Data first, then choose that file. Raycast only shares its current settings this way." />
      <Form.FilePicker
        id="file"
        title="New Export"
        allowMultipleSelection={false}
        value={files ?? []}
        onChange={setFiles}
      />
      <Form.PasswordField id="password" title="Export Passphrase" info="Used on this Mac only and never saved" />
      <Form.Dropdown id="mode" title="What to Do" defaultValue="off">
        <Form.Dropdown.Item value="off" title="Turn off all Pro commands" icon={Icon.EyeDisabled} />
        <Form.Dropdown.Item value="choose" title="Choose one by one" icon={Icon.CheckCircle} />
        <Form.Dropdown.Item value="restore" title="Restore what was turned off here" icon={Icon.RotateAntiClockwise} />
      </Form.Dropdown>
      <Form.Description
        text={`Changes are applied through Raycast's own import screen, where you confirm them. The list matches Raycast ${CATALOG_VERSION}.`}
      />
    </Form>
  );
}
