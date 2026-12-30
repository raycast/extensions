import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useReducer, useRef } from "react";
import { arabicError, checkImport, type Entry, entries, latinError, saveEntry, storedText } from "./lib/dictionary.ts";
import { Failure } from "./failure.tsx";
import { showFailure } from "./lib/toast.ts";
import { loadYomli, type Yomli } from "./lib/yomli.ts";

const SEARCH = "Search your words…";

const succeed = (title: string): Promise<unknown> => showToast({ style: Toast.Style.Success, title });

/** Makes a change and shows it once it is stored; tells whether it was. */
async function keep(
  { yomli, refresh }: FormProps,
  done: string,
  edit: (engine: Yomli["engine"]) => void,
): Promise<boolean> {
  try {
    await yomli.change(edit);
  } catch (error) {
    await showFailure("Could Not Save the Dictionary", error);
    return false;
  }
  refresh();
  await succeed(done);
  return true;
}

/** Runs a form's submit and goes back if it worked. Further submits meanwhile do nothing. */
function useSubmit(): (submit: () => Promise<boolean>) => Promise<void> {
  const { pop } = useNavigation();
  const busy = useRef(false);
  return async (submit) => {
    if (busy.current) return;
    busy.current = true;
    if (await submit()) pop();
    else busy.current = false;
  };
}

interface FormProps {
  yomli: Yomli;
  refresh: () => void;
}

function WordForm({ yomli, refresh, old }: FormProps & { old?: Entry }) {
  const submit = useSubmit();
  const { handleSubmit, itemProps } = useForm<{ latin: string; arabic: string }>({
    initialValues: { latin: old?.latin ?? "", arabic: old?.arabic ?? "" },
    validation: {
      // A key the engine made itself, like 3', may stay though it could not be typed in.
      latin: (latin = "") => (latin === old?.latin ? undefined : latinError(latin)),
      arabic: (arabic = "") => arabicError(arabic),
    },
    onSubmit: (entry) =>
      submit(() => keep({ yomli, refresh }, "Word Saved", (engine) => saveEntry(engine, entry, old))),
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title={old ? "Save Word" : "Add Word"} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Latin" placeholder="7abibi" {...itemProps.latin} />
      <Form.TextField title="Arabic" placeholder="حبيبي" {...itemProps.arabic} />
    </Form>
  );
}

function ImportForm({ yomli, refresh }: FormProps) {
  const submit = useSubmit();

  const read = async (file: string): Promise<boolean> => {
    let json: string;
    try {
      json = await readFile(file, "utf8");
    } catch (error) {
      await showFailure("Could Not Read the File", error);
      return false;
    }
    try {
      checkImport(json);
    } catch (error) {
      await showFailure("This Is Not a Yomli Dictionary", error);
      return false;
    }
    return keep({ yomli, refresh }, "Dictionary Imported", (engine) => engine.user.import(json));
  };
  const { handleSubmit, itemProps } = useForm<{ files: string[] }>({
    initialValues: { files: [] },
    validation: { files: (files) => (files?.length ? undefined : "Choose a file") },
    onSubmit: ({ files }) => submit(() => read(files[0]!)),
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        title="Dictionary File"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        {...itemProps.files}
      />
    </Form>
  );
}

/** Writes a new file in Downloads, never over one that is there, and returns its path. */
async function writeDownload(json: string): Promise<string> {
  const folder = path.join(homedir(), "Downloads");
  await mkdir(folder, { recursive: true });
  const today = new Date();
  const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  for (let number = 1; ; number++) {
    const suffix = number > 1 ? ` ${number}` : "";
    const file = path.join(folder, `yomli-dictionary-${date}${suffix}.json`);
    try {
      await writeFile(file, json, { flag: "wx" });
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

async function exportWords({ engine, unreadable }: Yomli): Promise<void> {
  try {
    const file = await writeDownload(unreadable() ?? engine.user.export());
    await showToast({
      style: Toast.Style.Success,
      title: "Exported to Downloads",
      message: path.basename(file),
      primaryAction: { title: "Show in Finder", onAction: () => void showInFinder(file) },
    });
  } catch (error) {
    await showFailure("Could Not Export", error);
  }
}

export default function Command() {
  const {
    data: yomli,
    error,
    isLoading,
    revalidate,
  } = usePromise(loadYomli, [], {
    failureToastOptions: { title: "Could Not Open Yomli" },
  });
  // The engine is changed in place, so a change needs a render of its own.
  const [, refresh] = useReducer((count: number) => count + 1, 0);

  if (!yomli) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder={SEARCH}>
        {error && <Failure title="Could Not Load Your Words" message={error.message} retry={revalidate} />}
      </List>
    );
  }

  const words = entries(yomli.engine);

  const remove = async (word: Entry): Promise<void> => {
    const { latin, arabic, typed } = word;
    const forgotten = typed ? `that ${latin} was kept as typed` : `${latin} as ${arabic}`;
    const confirmed = await confirmAlert({
      title: "Delete This Word?",
      message: `Yomli forgets ${forgotten}. This cannot be undone.`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await keep({ yomli, refresh }, "Word Deleted", ({ user }) => user.remove(latin, storedText(word)));
  };

  const removeAll = async (): Promise<void> => {
    const confirmed = await confirmAlert({
      title: "Delete All Words?",
      message: "This cannot be undone.",
      primaryAction: { title: "Delete All", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await keep({ yomli, refresh }, "All Words Deleted", ({ user }) => user.clear());
  };

  const exportAction = (
    <Action
      title="Export to Downloads"
      shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
      onAction={() => exportWords(yomli)}
    />
  );
  const removeAllAction = (
    <Action
      title="Delete All Words"
      style={Action.Style.Destructive}
      shortcut={Keyboard.Shortcut.Common.RemoveAll}
      onAction={removeAll}
    />
  );

  if (yomli.unreadable() !== undefined) {
    return (
      <List searchBarPlaceholder={SEARCH}>
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Read Your Words"
          description={
            "They are still stored, and new picks are not kept, so nothing is lost.\n" +
            "Export them to repair the file. Then delete all words and import it."
          }
          actions={
            <ActionPanel>
              {exportAction}
              {removeAllAction}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const addAction = (
    <Action.Push
      title="Add Word"
      shortcut={Keyboard.Shortcut.Common.New}
      target={<WordForm yomli={yomli} refresh={refresh} />}
    />
  );
  const importAction = (
    <Action.Push
      title="Import from File"
      shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
      target={<ImportForm yomli={yomli} refresh={refresh} />}
    />
  );

  return (
    <List searchBarPlaceholder={SEARCH}>
      {words.length === 0 ? (
        <List.EmptyView
          title="No Words Yet"
          description="Words you pick in Type Arabic are kept here, on this Mac only."
          actions={
            <ActionPanel>
              {addAction}
              {importAction}
            </ActionPanel>
          }
        />
      ) : (
        words.map((word) => (
          <List.Item
            key={`${word.latin}:${storedText(word)}`}
            title={word.latin}
            keywords={[word.arabic]}
            subtitle={word.typed ? "As typed" : word.arabic}
            accessories={[{ text: `${word.count}×` }, { date: new Date(word.lastUsed) }]}
            actions={
              <ActionPanel>
                <Action.Push title="Edit Word" target={<WordForm yomli={yomli} refresh={refresh} old={word} />} />
                {addAction}
                <Action
                  title="Delete Word"
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(word)}
                />
                {importAction}
                {exportAction}
                {removeAllAction}
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
