import { useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import * as fs from "node:fs";
import {
  LocalDatabase,
  ServBayService,
  getServBayPaths,
  controlService,
  createMySqlDatabaseDirect,
  createPostgreSqlDatabase,
  dropMySqlDatabase,
  dropPostgreSqlDatabase,
  defaultPgUser,
  listLocalDatabases,
  listServBayServices,
  isServBayInstalled,
} from "./lib/servbay";
import { ServBayNotInstalledView } from "./components/NotInstalledView";
import { createDatabaseViaMcp } from "./lib/mcp";

function CreateDatabaseForm({ onCreated }: { onCreated: () => void }) {
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { data: services, isLoading } = usePromise(listServBayServices, [], {
    onError: (err) => {
      void showFailureToast(err, {
        title: "Failed to read installed databases",
      });
    },
  });
  const engines = (services ?? []).filter(
    (s) => s.service === "postgresql" || s.service === "mysql",
  );

  const handleSubmit = async (values: { engine: string; dbName: string }) => {
    const name = values.dbName.trim();
    if (!/^[a-zA-Z0-9_]+$/.test(name)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid database name",
        message: "Use letters, numbers, and underscores only.",
      });
      return;
    }
    const target = engines.find((s) => s.id === values.engine);
    if (!target) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No database engine selected",
      });
      return;
    }

    setIsSubmitting(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Creating ${name} on ${target.displayName}...`,
    });

    try {
      await controlService("start", target.service, target.ctlVersion).catch(
        () => undefined,
      );
      if (target.service === "postgresql") {
        await createPostgreSqlDatabase(name, target.ctlVersion);
      } else {
        const createdDirect = await createMySqlDatabaseDirect(
          name,
          target.ctlVersion,
        );
        if (!createdDirect) {
          await createDatabaseViaMcp("mysql", name);
        }
      }
      toast.style = Toast.Style.Success;
      toast.title = `Database "${name}" created`;
      onCreated();
      pop();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to create database";
      toast.message = err instanceof Error ? err.message : String(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Form
      isLoading={isSubmitting || isLoading}
      navigationTitle="Create ServBay Database"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Database"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="engine" title="Database Engine">
        {engines.map((svc: ServBayService) => (
          <Form.Dropdown.Item
            key={svc.id}
            value={svc.id}
            title={svc.displayName}
            icon={Icon.Coin}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="dbName"
        title="Database Name"
        placeholder="my_project_dev"
        info="Letters, numbers, and underscores only."
      />
    </Form>
  );
}

function buildDatabaseUrl(db: LocalDatabase, prefs: Preferences): string {
  if (db.engine === "postgresql") {
    const user = prefs.pgUser?.trim() || defaultPgUser();
    const pass = prefs.pgPassword || "ServBay.dev";
    return `postgresql://${user}:${encodeURIComponent(pass)}@localhost:5432/${db.name}`;
  }
  const user = prefs.mysqlUser?.trim() || "root";
  const passPart = prefs.mysqlPassword
    ? `:${encodeURIComponent(prefs.mysqlPassword)}`
    : "";
  return `mysql://${user}${passPart}@127.0.0.1:3306/${db.name}`;
}

function envValue(value: string): string {
  return `"${value.replace(/[\\"$]/g, "\\$&")}"`;
}

function buildEnvBlock(db: LocalDatabase, prefs: Preferences): string {
  if (db.engine === "postgresql") {
    const user = prefs.pgUser?.trim() || defaultPgUser();
    const pass = prefs.pgPassword || "ServBay.dev";
    return [
      "DB_CONNECTION=pgsql",
      "DB_HOST=127.0.0.1",
      "DB_PORT=5432",
      `DB_DATABASE=${envValue(db.name)}`,
      `DB_USERNAME=${envValue(user)}`,
      `DB_PASSWORD=${envValue(pass)}`,
    ].join("\n");
  }
  const user = prefs.mysqlUser?.trim() || "root";
  const pass = prefs.mysqlPassword || "";
  const sock = `${getServBayPaths().tmp}/mysql-${db.engineVersion}.sock`;
  return [
    "DB_CONNECTION=mysql",
    "DB_HOST=127.0.0.1",
    "DB_PORT=3306",
    `DB_SOCKET=${envValue(sock)}`,
    `DB_DATABASE=${envValue(db.name)}`,
    `DB_USERNAME=${envValue(user)}`,
    `DB_PASSWORD=${envValue(pass)}`,
  ].join("\n");
}

function ServBayDatabasesCommandContent() {
  const {
    data,
    isLoading,
    error,
    revalidate: refresh,
  } = usePromise(listLocalDatabases, [], {
    onError: (err) => {
      void showFailureToast(err, { title: "Failed to list databases" });
    },
  });
  const databases = data ?? [];
  const prefs = getPreferenceValues<Preferences>();
  const hasDbeaver = fs.existsSync("/Applications/DBeaver.app");

  const pgDbs = databases.filter((d) => d.engine === "postgresql");
  const mysqlDbs = databases.filter((d) => d.engine === "mysql");

  const handleDrop = async (db: LocalDatabase) => {
    const confirmed = await confirmAlert({
      title: `Drop database "${db.name}"?`,
      message: `This permanently deletes ${db.name} and all its data from ${db.engine === "postgresql" ? "PostgreSQL" : "MySQL"} ${db.engineVersion}. This cannot be undone.`,
      primaryAction: {
        title: "Drop Database",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Dropping ${db.name}...`,
    });
    try {
      if (!db.engineRunning) {
        await controlService("start", db.engine, db.engineVersion);
      }
      if (db.engine === "postgresql") {
        await dropPostgreSqlDatabase(db.name, db.engineVersion);
      } else {
        await dropMySqlDatabase(db.name, db.engineVersion);
      }
      toast.style = Toast.Style.Success;
      toast.title = `Database "${db.name}" dropped`;
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to drop database";
      toast.message =
        db.engine === "mysql"
          ? "Check the MySQL user and password in Extension Preferences."
          : err instanceof Error
            ? err.message
            : String(err);
    }
  };

  const renderDb = (db: LocalDatabase) => {
    const dbUrl = buildDatabaseUrl(db, prefs);
    const envBlock = buildEnvBlock(db, prefs);

    return (
      <List.Item
        key={`${db.engine}-${db.name}`}
        icon={{
          source: Icon.Coin,
          tintColor: db.engineRunning ? Color.Green : Color.SecondaryText,
        }}
        title={db.name}
        subtitle={
          db.engine === "postgresql"
            ? `PostgreSQL ${db.engineVersion}`
            : `MySQL ${db.engineVersion}`
        }
        keywords={[db.engine, db.name]}
        accessories={[
          {
            tag: { value: db.sizeLabel, color: Color.Blue },
            tooltip: "On-disk database size",
          },
          {
            tag: {
              value: db.engineRunning ? "Engine Up" : "Engine Stopped",
              color: db.engineRunning ? Color.Green : Color.SecondaryText,
            },
          },
        ]}
        actions={
          <ActionPanel>
            <ActionPanel.Section title={db.name}>
              <Action.CopyToClipboard
                title="Copy DATABASE_URL"
                content={dbUrl}
                concealed
              />
              <Action.CopyToClipboard
                title="Copy Env Block"
                content={envBlock}
                concealed
                shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
              />
              <Action.CopyToClipboard
                title="Copy Database Name"
                content={db.name}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              {hasDbeaver && (
                <Action.Open
                  title="Open DBeaver"
                  target="/Applications/DBeaver.app"
                  icon={Icon.AppWindow}
                  shortcut={Keyboard.Shortcut.Common.Open}
                />
              )}
            </ActionPanel.Section>

            <ActionPanel.Section title="Manage">
              <Action.Push
                title="Create New Database"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<CreateDatabaseForm onCreated={refresh} />}
              />
              {!db.engineRunning && (
                <Action
                  title={`Start ${db.engine === "postgresql" ? "PostgreSQL" : "MySQL"}`}
                  icon={Icon.Play}
                  onAction={async () => {
                    await showToast({
                      style: Toast.Style.Animated,
                      title: "Starting database engine...",
                    });
                    await controlService("start", db.engine, db.engineVersion);
                    await refresh();
                    await showToast({
                      style: Toast.Style.Success,
                      title: "Database engine started",
                    });
                  }}
                />
              )}
              <Action
                title="Refresh List"
                icon={Icon.RotateClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
            </ActionPanel.Section>

            <ActionPanel.Section title="Danger Zone">
              <Action
                title="Drop Database"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => handleDrop(db)}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search PostgreSQL and MySQL databases..."
      actions={
        <ActionPanel>
          <Action.Push
            title="Create New Database"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={<CreateDatabaseForm onCreated={refresh} />}
          />
          <Action
            title="Refresh List"
            icon={Icon.RotateClockwise}
            onAction={refresh}
          />
        </ActionPanel>
      }
    >
      {error && !data && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not List Databases"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.RotateClockwise}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      )}
      <List.Section
        title="PostgreSQL Databases"
        subtitle={
          pgDbs.length > 0
            ? `${pgDbs.length} databases`
            : "Start PostgreSQL to list live databases"
        }
      >
        {pgDbs.map(renderDb)}
      </List.Section>
      <List.Section
        title="MySQL Databases"
        subtitle={`${mysqlDbs.length} databases`}
      >
        {mysqlDbs.map(renderDb)}
      </List.Section>
    </List>
  );
}

export default function ServBayDatabasesCommand() {
  if (!isServBayInstalled()) return <ServBayNotInstalledView />;
  return <ServBayDatabasesCommandContent />;
}
