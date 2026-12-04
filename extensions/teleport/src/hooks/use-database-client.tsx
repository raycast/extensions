import { useEffect, useState } from "react";
import { LocalStorage } from "@raycast/api";

export type DatabaseClient = "tableplus" | "dbeaver" | "terminal";

export interface DatabaseClientSettings {
  client: DatabaseClient;
}

const STORAGE_KEY = "database-client";
const CLIENTS: DatabaseClient[] = ["tableplus", "dbeaver", "terminal"];

function parse(raw: string | undefined): DatabaseClientSettings | undefined {
  try {
    const value = JSON.parse(raw ?? "");
    if (CLIENTS.includes(value?.client)) {
      return { client: value.client };
    }
  } catch (e) {
    //
  }
  return undefined;
}

// The database client is chosen on first use (no value stored yet) and can be
// changed later from the action panel.
export function useDatabaseClient() {
  const [settings, setSettings] = useState<DatabaseClientSettings | undefined>();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    LocalStorage.getItem<string>(STORAGE_KEY).then((raw) => {
      setSettings(parse(raw));
      setIsLoading(false);
    });
  }, []);

  async function save(value: DatabaseClientSettings) {
    setSettings(value);
    await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  }

  return { settings, isLoading, save };
}
