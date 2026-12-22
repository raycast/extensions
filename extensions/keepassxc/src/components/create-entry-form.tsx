import { useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  LocalStorage,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";

import { getMissingGroups, validateTitle } from "../entries/entry-creation";
import { createEntry, type EntryFields, exportXml } from "../keepassxc/cli";
import { getKeepassxcCliErrorMessage, showToastKeepassxcCliErrors } from "../keepassxc/cli-errors";
import { DEFAULT_GENERATOR_OPTIONS, generatePassword, type GeneratorOptions } from "../keepassxc/password-generator";
import { type Group, parseXmlGroups } from "../keepassxc/xml-entries-parser";
import type { Database } from "../storage/database-cache";
import { readJson, showStorageError } from "../storage/local-storage";
import { useFormWithToast } from "../utils/form";
import { truncate } from "../utils/text";

/** `LocalStorage` key of the options of the password generator */
const GENERATOR_KEY = "passwordGenerator";

/** The shortcut generating a password, as written in the hint of the password field */
const GENERATE_SHORTCUT = process.platform === "win32" ? "Ctrl+G" : "⌘G";

interface CreateEntryFormProps {
  /** The unlocked databases */
  databases: Database[];
  /** The passwords of the unlocked databases, by path */
  passwords: Record<string, string>;
  /** The database (path) and group selected by default */
  defaultGroup?: { path: string; group: string };
  /** The title by default */
  defaultTitle?: string;
  /** A function called with the database of the entry once it is created */
  onCreate: (database: Database) => void;
}

type CreateEntryFormValues = EntryFields & {
  database: string;
  /** The group, as its absolute path (`/` for the root group) */
  group: string;
  /** The path of a group to create in the selected one */
  newGroup: string;
};

/**
 * Form creating an entry
 *
 * Its group is chosen among the groups of the database, or created in one of them.
 * The password can be generated with KeePassXC's generator, whose options are kept
 * for the next entries. A new entry is given a generated password
 */
function CreateEntryForm({ databases, passwords, defaultGroup, defaultTitle, onCreate }: CreateEntryFormProps) {
  const { pop } = useNavigation();
  const [showPassword, setShowPassword] = useState(false);
  // whether to copy the password once the entry is saved
  const copyPassword = useRef(false);
  const [generatorOptions, setGeneratorOptions] = useState(DEFAULT_GENERATOR_OPTIONS);
  const [generatorError, setGeneratorError] = useState<string>();
  // the number of the last generation: the CLI runs can end in any order
  const lastGeneration = useRef(0);

  const initialPath = defaultGroup?.path || databases[0].path;
  const initialGroup = defaultGroup?.path === initialPath ? defaultGroup.group : "";
  const findDatabase = (path: string) => databases.find((database) => database.path === path) ?? databases[0];
  // the group of the entry: the new group, if any, in the selected one
  const getEntryGroup = (group: string, newGroup: string) =>
    `${group}/${newGroup}`
      .split("/")
      .map((level) => level.trim())
      .filter(Boolean)
      .join("/");

  const { handleSubmit, itemProps, refuse, setValidationError, setValue, values } =
    useFormWithToast<CreateEntryFormValues>("Can't Create Entry", {
      initialValues: {
        database: initialPath,
        group: `/${initialGroup}`,
        newGroup: "",
        title: defaultTitle ?? "",
        username: "",
        password: "",
        url: "",
      },
      // the database dropdown isn't rendered with a single database: Raycast doesn't submit it
      async onSubmit({ database: path = initialPath, group, newGroup, ...fields }): Promise<void> {
        // the groups are needed to check the title (unchecked while they load) and create the missing ones
        if (!groups) {
          // e.g. the database was deleted, or its password changed
          if (error) showToastKeepassxcCliErrors(error);
          else showToast(Toast.Style.Failure, "Loading the Groups", "Try again in a moment");
          return;
        }
        const entryGroup = getEntryGroup(group, newGroup);
        const titleError = validateTitle(fields.title, entryGroup, groups);
        if (titleError) return refuse({ title: titleError });
        const toast = await showToast(Toast.Style.Animated, "Creating Entry...");
        const database = findDatabase(path);
        try {
          await createEntry(
            database,
            passwords[path] ?? "",
            groups.map(({ path }) => path),
            { group: entryGroup, ...fields },
          );
        } catch (error) {
          return showToastKeepassxcCliErrors(error as Error);
        }
        if (copyPassword.current) await Clipboard.copy(fields.password, { concealed: true });
        toast.style = Toast.Style.Success;
        toast.title = "Entry Created";
        if (copyPassword.current) toast.message = "Password copied to clipboard";
        onCreate(database);
        pop();
      },
    });

  const { data, error, isLoading } = usePromise(
    async (path: string) => {
      const database = findDatabase(path);
      return parseXmlGroups(await exportXml(database, passwords[path] ?? ""));
    },
    [values.database],
    {
      // the title is checked in the groups of the selected database once loaded
      onData: (loadedGroups: Group[]): void => checkTitle(getEntryGroup(values.group, values.newGroup), loadedGroups),
      onError: showToastKeepassxcCliErrors,
    },
  );
  // while loading, or on error, `data` still holds the groups of the previously selected database
  const groups = isLoading || error ? undefined : data;
  // checks the title in the group, once the groups are loaded (also on submit), when the title or its group changes
  const checkTitle = (entryGroup: string, loadedGroups: Group[] | undefined = groups): void => {
    if (loadedGroups) setValidationError("title", validateTitle(values.title, entryGroup, loadedGroups));
  };

  const isLengthValid = (options: GeneratorOptions) =>
    Number.isInteger(options.length) && options.length >= 4 && options.length <= 128;
  // the CLI uses its default characters if none is selected
  const hasCharacters = (options: GeneratorOptions) =>
    options.lower || options.upper || options.numbers || options.special;

  const generate = async (options: GeneratorOptions) => {
    // counted even if invalid, so that a previous run doesn't set its password
    const generation = ++lastGeneration.current;
    if (!isLengthValid(options) || !hasCharacters(options)) return;
    try {
      const password = await generatePassword(options);
      if (generation !== lastGeneration.current) return;
      setValue("password", password);
      setGeneratorError(undefined);
    } catch (error) {
      if (generation === lastGeneration.current) setGeneratorError(getKeepassxcCliErrorMessage(error as Error));
    }
  };

  // a new entry is given a generated password, once the options are loaded
  usePromise(() => readJson(GENERATOR_KEY, DEFAULT_GENERATOR_OPTIONS), [], {
    onData(options) {
      setGeneratorOptions(options);
      generate(options);
    },
    onError: showStorageError,
  });

  const changeGeneratorOptions = (changes: Partial<GeneratorOptions>) => {
    const options = { ...generatorOptions, ...changes };
    setGeneratorOptions(options);
    LocalStorage.setItem(GENERATOR_KEY, JSON.stringify(options)).catch(showStorageError);
    generate(options);
  };

  const PasswordInput = showPassword ? Form.TextField : Form.PasswordField;
  // the selected group is listed while the groups load
  const groupPaths = groups?.map(({ path }) => `/${path}`) ?? [values.group];
  const entryGroup = getEntryGroup(values.group, values.newGroup);
  const missingGroups = getMissingGroups(
    (groups ?? []).map(({ path }) => path),
    entryGroup,
  );

  return (
    <Form
      navigationTitle="Create Entry"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Entry"
            icon={Icon.Plus}
            onSubmit={(values: CreateEntryFormValues) => {
              copyPassword.current = false;
              handleSubmit(values);
            }}
          />
          <Action.SubmitForm
            title="Create Entry and Copy Password"
            icon={Icon.Clipboard}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "enter" },
              Windows: { modifiers: ["ctrl", "shift"], key: "enter" },
            }}
            onSubmit={(values: CreateEntryFormValues) => {
              copyPassword.current = true;
              handleSubmit(values);
            }}
          />
          <Action
            title="Generate Password"
            icon={Icon.Wand}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "g" }, Windows: { modifiers: ["ctrl"], key: "g" } }}
            onAction={() => generate(generatorOptions)}
          />
          <Action
            title={showPassword ? "Hide Password" : "Show Password"}
            icon={showPassword ? Icon.EyeDisabled : Icon.Eye}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "i" }, Windows: { modifiers: ["ctrl"], key: "i" } }}
            onAction={() => setShowPassword(!showPassword)}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Entry" />
      <Form.TextField
        title="Title"
        placeholder="Account or service name"
        info="This extension tells entries apart by their title, so each title must be unique in its group and can't contain /. For other titles, create the entry in the KeePassXC app"
        autoFocus
        {...itemProps.title}
        onBlur={() => checkTitle(entryGroup)}
      />
      <Form.TextField title="Username" placeholder="Username or email" {...itemProps.username} />
      <PasswordInput
        title="Password"
        placeholder="Enter or generate a password"
        info={`Generate one with ${GENERATE_SHORTCUT}`}
        {...itemProps.password}
      />
      <Form.TextField title="URL" placeholder="https://example.com" {...itemProps.url} />
      <Form.Separator />
      <Form.Description text="Location" />
      {databases.length > 1 && (
        <Form.Dropdown
          title="Database"
          {...itemProps.database}
          onChange={(path) => {
            itemProps.database.onChange?.(path);
            setValue("group", "/");
          }}
        >
          {databases.map(({ name, path }) => (
            <Form.Dropdown.Item key={path} title={truncate(name, 40)} value={path} icon={Icon.HardDrive} />
          ))}
        </Form.Dropdown>
      )}
      <Form.Dropdown
        title="Group"
        {...itemProps.group}
        onChange={(group) => {
          itemProps.group.onChange?.(group);
          checkTitle(getEntryGroup(group, values.newGroup));
        }}
      >
        {groupPaths.map((path) => (
          <Form.Dropdown.Item key={path} title={path} value={path} icon={Icon.Folder} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        title="New Group"
        placeholder="Optional"
        info="Created in the selected group. Use / for nested groups"
        {...itemProps.newGroup}
        onBlur={() => checkTitle(entryGroup)}
      />
      {missingGroups.length > 0 && <Form.Description text={`Creates /${missingGroups[missingGroups.length - 1]}`} />}
      <Form.Separator />
      <Form.Description text="Password Generator" />
      <Form.TextField
        id="length"
        title="Length"
        info="Changing an option generates a new password"
        value={String(generatorOptions.length)}
        error={isLengthValid(generatorOptions) ? undefined : "Between 4 and 128"}
        onChange={(length) => changeGeneratorOptions({ length: Number(length) || 0 })}
      />
      <Form.Checkbox
        id="lower"
        title="Characters"
        label="a-z"
        error={hasCharacters(generatorOptions) ? generatorError : "Select at least one"}
        value={generatorOptions.lower}
        onChange={(lower) => changeGeneratorOptions({ lower })}
      />
      <Form.Checkbox
        id="upper"
        label="A-Z"
        value={generatorOptions.upper}
        onChange={(upper) => changeGeneratorOptions({ upper })}
      />
      <Form.Checkbox
        id="numbers"
        label="0-9"
        value={generatorOptions.numbers}
        onChange={(numbers) => changeGeneratorOptions({ numbers })}
      />
      <Form.Checkbox
        id="special"
        label="/*+&…"
        value={generatorOptions.special}
        onChange={(special) => changeGeneratorOptions({ special })}
      />
      <Form.Checkbox
        id="excludeSimilar"
        label="Exclude look-alike characters"
        value={generatorOptions.excludeSimilar}
        onChange={(excludeSimilar) => changeGeneratorOptions({ excludeSimilar })}
      />
      <Form.TextField
        id="exclude"
        title="Exclude Characters"
        placeholder="Optional"
        value={generatorOptions.exclude}
        onChange={(exclude) => changeGeneratorOptions({ exclude })}
      />
    </Form>
  );
}

export { CreateEntryForm };
