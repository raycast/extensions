import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, List } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";

import { AddDatabaseAction, DatabaseForm, NoDatabaseView } from "./components/add-database-form";
import { type Database, DATABASES_KEY, deleteDatabaseCache } from "./storage/database-cache";
import { showStorageError } from "./storage/local-storage";
import { truncate } from "./utils/text";

/**
 * The entry point of the Manage Databases command
 *
 * Lists the databases searched by the Search command, to add, edit or remove them
 */
export default function Command() {
  const { value: databases = [], setValue: setDatabases, isLoading } = useLocalStorage<Database[]>(DATABASES_KEY, []);

  // stored sorted by name, so every list of databases (here, in the search and the unlock form) is sorted the same way
  const saveDatabases = (databases: Database[]) => setDatabases(databases.sort((a, b) => a.name.localeCompare(b.name)));

  const addDatabase = (database: Database) => saveDatabases([...databases, database]);

  const editDatabase = (original: Database, edited: Database) => {
    saveDatabases(databases.map((database) => (database.path === original.path ? edited : database)));
    // the cache is stored by path, so it is invalidated when the file changes
    if (edited.path !== original.path) deleteDatabaseCache(original.path).catch(showStorageError);
  };

  const removeDatabase = async (database: Database) => {
    const isConfirmed = await confirmAlert({
      title: `Remove ${database.name}?`,
      message: "The database file isn't deleted.",
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (isConfirmed) {
      setDatabases(databases.filter(({ path }) => path !== database.path));
      deleteDatabaseCache(database.path).catch(showStorageError);
    }
  };

  return (
    <List isLoading={isLoading}>
      {databases.map((database) => (
        <List.Item
          key={database.path}
          icon={Icon.HardDrive}
          title={{ value: truncate(database.name, 20), tooltip: database.name }}
          subtitle={{ value: database.path, tooltip: database.path }}
          actions={
            <ActionPanel>
              <Action.Push
                title="Edit Database"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={
                  <DatabaseForm
                    databases={databases}
                    database={database}
                    onSave={(edited) => editDatabase(database, edited)}
                  />
                }
              />
              <AddDatabaseAction databases={databases} onSave={addDatabase} />
              <Action
                title="Remove Database"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => removeDatabase(database)}
              />
            </ActionPanel>
          }
        />
      ))}
      <NoDatabaseView databases={databases} onSave={addDatabase} />
    </List>
  );
}
