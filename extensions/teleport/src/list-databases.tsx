import {
  List,
  ActionPanel,
  Action,
  showToast,
  Toast,
  getPreferenceValues,
  Form,
  Icon,
  Color,
  useNavigation,
  getApplications,
} from "@raycast/api";
import { runAppleScript } from "run-applescript";
import {
  databasesList,
  connectToDatabase,
  connectToDatabaseWithDBeaver,
  dbeaverDriver,
  databaseProxyCommand,
  appleScriptTerminalCommand,
  capitalize,
} from "./utils";
import { useMemo, useState } from "react";
import { useFavorite } from "./hooks/use-favorite";
import { usePreferences } from "./hooks/use-preferences";
import { FormValidation, useForm, usePromise } from "@raycast/utils";
import { DatabaseClient, DatabaseClientSettings, useDatabaseClient } from "./hooks/use-database-client";

interface Environment {
  value: string;
  label: string;
  color: string;
}

// TablePlus's fixed connection environments: the `environment` URL parameter only
// accepts these values. The status-bar color of each is configurable in preferences.
const ENVIRONMENT_DEFS = [
  { value: "local", label: "Local", preference: "colorLocal", defaultColor: "006633" },
  { value: "testing", label: "Testing", preference: "colorTesting", defaultColor: "666666" },
  { value: "development", label: "Development", preference: "colorDevelopment", defaultColor: "003366" },
  { value: "staging", label: "Staging", preference: "colorStaging", defaultColor: "996633" },
  { value: "production", label: "Production", preference: "colorProduction", defaultColor: "660000" },
];

function hexColor(value: unknown, fallback: string): string {
  const raw = String(value ?? "")
    .trim()
    .replace(/^#/, "")
    .toUpperCase();
  return /^[0-9A-F]{6}$/.test(raw) ? raw : fallback;
}

function resolveEnvironments(prefs: Record<string, unknown>): Environment[] {
  return ENVIRONMENT_DEFS.map((env) => ({
    value: env.value,
    label: env.label,
    color: hexColor(prefs[env.preference], env.defaultColor),
  }));
}

async function open(
  name: string,
  protocol: string,
  database: string,
  environment: Environment | undefined,
  clientSettings: DatabaseClientSettings,
  pop?: () => void
) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Connecting...",
  });

  const prefs = getPreferenceValues();
  const windowMode = prefs.openInNewWindow ? "isolated" : "tabbed";

  if (clientSettings.client === "terminal") {
    try {
      pop && pop();
      await runAppleScript(
        appleScriptTerminalCommand(prefs.terminal.name, databaseProxyCommand(name, prefs.username, database))
      );
      toast.style = Toast.Style.Success;
      toast.title = "Proxy started in terminal";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failure !";
      toast.message = err instanceof Error ? err.message : String(err);
    }
    return;
  }

  if (clientSettings.client === "dbeaver") {
    const driver = dbeaverDriver(protocol);
    if (!driver) {
      toast.style = Toast.Style.Failure;
      toast.title = `${capitalize(protocol)} is not supported in DBeaver`;
      return;
    }

    try {
      pop && pop();
      connectToDatabaseWithDBeaver(name, prefs.username, database, driver);
      toast.style = Toast.Style.Success;
      toast.title = "Opening in DBeaver";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failure !";
      toast.message = err instanceof Error ? err.message : String(err);
    }
    return;
  }

  try {
    pop && pop();
    connectToDatabase(
      name,
      prefs.username,
      protocol,
      database,
      windowMode,
      environment?.value ?? "",
      environment?.color ?? ""
    );
    toast.style = Toast.Style.Success;
    toast.title = "Success !";
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "Failure !";
  }
}

function OpenWithDatabaseForm(props: {
  name: string;
  protocol: string;
  environment?: Environment;
  clientSettings: DatabaseClientSettings;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<SetupDefaultDatabaseFormValues>({
    async onSubmit(values) {
      await open(props.name, props.protocol, values.database, props.environment, props.clientSettings, pop);
    },
    validation: {
      database: FormValidation.Required,
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Database" {...itemProps.database} />
    </Form>
  );
}

const CLIENT_OPTIONS: { value: DatabaseClient; title: string; bundleId?: string }[] = [
  { value: "tableplus", title: "TablePlus", bundleId: "com.tinyapp.TablePlus" },
  { value: "dbeaver", title: "DBeaver", bundleId: "org.jkiss.dbeaver.core.product" },
  { value: "terminal", title: "Terminal (proxy only)" },
];

interface DatabaseClientFormValues {
  client: string;
}

function DatabaseClientForm(props: {
  current?: DatabaseClientSettings;
  onSave: (settings: DatabaseClientSettings) => Promise<void>;
  popOnSave?: boolean;
}) {
  const { pop } = useNavigation();
  const { data: applications, isLoading } = usePromise(getApplications);
  const installed = new Set((applications ?? []).map((app) => app.bundleId));
  const isInstalled = (option: (typeof CLIENT_OPTIONS)[number]) => !option.bundleId || installed.has(option.bundleId);
  const [client, setClient] = useState<string>(props.current?.client ?? "");

  // Preselect the first installed app on first use, once applications are known.
  const fallback = CLIENT_OPTIONS.find(isInstalled)?.value ?? "terminal";
  const selected = client || fallback;

  async function handleSubmit(values: DatabaseClientFormValues) {
    await props.onSave({ client: values.client as DatabaseClient });
    if (props.popOnSave) {
      pop();
    }
    await showToast({ style: Toast.Style.Success, title: "Database client saved" });
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle="Database Client"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Choose the application used to open Teleport databases. You can change it later with the Change Database Client action." />
      {!isLoading && (
        <Form.Dropdown id="client" title="Open With" value={selected} onChange={setClient}>
          {CLIENT_OPTIONS.map((option) => (
            <Form.Dropdown.Item
              key={option.value}
              value={option.value}
              title={isInstalled(option) ? option.title : `${option.title} (not installed)`}
              icon={option.bundleId ? Icon.AppWindow : Icon.Terminal}
            />
          ))}
        </Form.Dropdown>
      )}
      {!isLoading && selected === "terminal" && (
        <Form.Description text="Starts the Teleport proxy in the terminal set in the extension preferences; connect your own client to the printed address." />
      )}
    </Form>
  );
}

interface SetupDefaultDatabaseFormValues {
  database: string;
}

function SetupDefaultDatabaseForm(props: {
  name: string;
  defaults: Map<string, string>;
  setDefaults: (key: string, value: string) => void;
}) {
  const { pop } = useNavigation();

  const { handleSubmit, itemProps } = useForm<SetupDefaultDatabaseFormValues>({
    async onSubmit(values) {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Connecting...",
      });

      try {
        pop();
        props.setDefaults(props.name, values.database);
        toast.style = Toast.Style.Success;
        toast.title = "Success !";
      } catch (err) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failure !";
      }
    },
    initialValues: {
      database: props.defaults.get(props.name) ?? "",
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Database" {...itemProps.database} />
    </Form>
  );
}

interface SetupEnvironmentFormValues {
  environment: string;
}

function SetupEnvironmentForm(props: {
  storageKey: string;
  current: string;
  environments: Environment[];
  setEnvironment: (key: string, value: string) => void;
  unsetEnvironment: (key: string) => void;
}) {
  const { pop } = useNavigation();

  const { handleSubmit, itemProps } = useForm<SetupEnvironmentFormValues>({
    async onSubmit(values) {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Saving...",
      });

      try {
        pop();
        if (values.environment) {
          props.setEnvironment(props.storageKey, values.environment);
        } else {
          props.unsetEnvironment(props.storageKey);
        }
        toast.style = Toast.Style.Success;
        toast.title = "Success !";
      } catch (err) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failure !";
      }
    },
    initialValues: {
      environment: props.environments.some((env) => env.value === props.current) ? props.current : "",
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Environment" {...itemProps.environment}>
        <Form.Dropdown.Item value="" title="None" icon={Icon.Circle} />
        {props.environments.map((env) => (
          <Form.Dropdown.Item
            key={env.value}
            value={env.value}
            title={env.label}
            icon={{ source: Icon.CircleFilled, tintColor: `#${env.color}` }}
          />
        ))}
      </Form.Dropdown>
    </Form>
  );
}

interface Item {
  metadata: {
    name: string;
    description: string;
  };
  spec: {
    protocol: string;
  };
}

export default function Command() {
  const { settings: clientSettings, isLoading: isClientLoading, save: saveClient } = useDatabaseClient();

  if (isClientLoading) {
    return <List isLoading />;
  }

  if (!clientSettings) {
    return <DatabaseClientForm onSave={saveClient} />;
  }

  return <DatabaseList clientSettings={clientSettings} saveClient={saveClient} />;
}

function DatabaseList(props: {
  clientSettings: DatabaseClientSettings;
  saveClient: (settings: DatabaseClientSettings) => Promise<void>;
}) {
  const { clientSettings, saveClient } = props;
  const { data, isLoading } = databasesList();
  const [searchText, setSearchText] = useState("");
  const { list, toggleFavorite } = useFavorite<string>("databases");
  const { list: defaults, set: setDefaults } = usePreferences("database-defaults");
  const {
    list: environmentValues,
    set: setEnvironment,
    unset: unsetEnvironment,
  } = usePreferences("database-environments");
  const prefs = getPreferenceValues();
  const environments = resolveEnvironments(prefs);
  const cluster = String(prefs.proxy ?? "");
  const results = useMemo(() => JSON.parse(data || "[]") || [], [data, defaults]).reduce(
    (acc: Record<string, Item[]>, item: Item) => {
      if (searchText.length > 0 && !item.metadata.name.toLowerCase().includes(searchText.toLowerCase())) {
        return acc;
      }

      if (list.has(item.metadata.name)) {
        acc["favorites"] ? acc["favorites"].push(item) : (acc["favorites"] = [item]);
        return acc;
      }

      const protocol = item.spec.protocol;
      acc[protocol] ? acc[protocol].push(item) : (acc[protocol] = [item]);

      return acc;
    },
    {}
  );

  return (
    <List isLoading={isLoading} filtering={false} onSearchTextChange={setSearchText}>
      {(Object.entries(results) as [string, Item[]][])
        .sort(([protocolA]: [string, Item[]], [protocolB]: [string, Item[]]) => {
          if (protocolA === "favorites") {
            return -1;
          }

          if (protocolB === "favorites") {
            return 1;
          }

          return protocolA.localeCompare(protocolB);
        })
        .map(([protocol, group]: [string, Item[]]) => {
          return (
            <List.Section title={capitalize(protocol)} key={protocol}>
              {group
                .sort((itemA: Item, itemB: Item) => itemA.metadata.name.localeCompare(itemB.metadata.name))
                .map((item: Item, index: number) => {
                  const name = item.metadata.name;
                  const protocol = item.spec.protocol;
                  // Scope the stored environment to the active cluster so same-named
                  // databases in different clusters do not share a tag.
                  const environmentKey = `${cluster}::${name}`;
                  const environment = environments.find((env) => env.value === environmentValues.get(environmentKey));
                  return (
                    <List.Item
                      key={name + protocol + index}
                      title={name}
                      subtitle={item.metadata.description}
                      accessories={[
                        {
                          icon: list.has(name)
                            ? {
                                source: Icon.Star,
                                tintColor: Color.Yellow,
                              }
                            : undefined,
                        },
                        {
                          tag: environment
                            ? {
                                value: environment.label,
                                color: `#${environment.color}`,
                              }
                            : "",
                        },
                        {
                          tag: defaults.get(name)
                            ? {
                                value: defaults.get(name),
                              }
                            : "",
                        },
                        { tag: { value: capitalize(protocol) } },
                      ]}
                      icon={{ source: Icon.Dot, tintColor: Color.Green }}
                      actions={
                        <ActionPanel>
                          <Action
                            title="Open"
                            icon={Icon.Terminal}
                            onAction={() => open(name, protocol, defaults.get(name) ?? "", environment, clientSettings)}
                          />
                          <Action.Push
                            title="Open With Database"
                            icon={Icon.Terminal}
                            target={
                              <OpenWithDatabaseForm
                                name={name}
                                protocol={protocol}
                                environment={environment}
                                clientSettings={clientSettings}
                              />
                            }
                          />
                          <Action.Push
                            title="Setup Default Database"
                            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                            icon={Icon.Cog}
                            target={
                              <SetupDefaultDatabaseForm name={name} defaults={defaults} setDefaults={setDefaults} />
                            }
                          />
                          <Action.Push
                            title="Setup Environment"
                            shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
                            icon={Icon.Tag}
                            target={
                              <SetupEnvironmentForm
                                storageKey={environmentKey}
                                current={environmentValues.get(environmentKey) ?? ""}
                                environments={environments}
                                setEnvironment={setEnvironment}
                                unsetEnvironment={unsetEnvironment}
                              />
                            }
                          />
                          <Action.Push
                            title="Change Database Client"
                            shortcut={{ modifiers: ["cmd", "shift"], key: "o" }}
                            icon={Icon.AppWindow}
                            target={<DatabaseClientForm current={clientSettings} onSave={saveClient} popOnSave />}
                          />
                          <Action
                            title={list.has(name) ? "Unfavorite" : "Favorite"}
                            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                            icon={Icon.Star}
                            onAction={() => toggleFavorite(name)}
                          />
                          <Action.CopyToClipboard content={name} shortcut={{ modifiers: ["cmd", "shift"], key: "c" }} />
                        </ActionPanel>
                      }
                    />
                  );
                })}
            </List.Section>
          );
        })}
    </List>
  );
}
