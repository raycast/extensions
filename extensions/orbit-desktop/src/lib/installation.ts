import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { Connection } from "./client.ts";

interface InstalledApplication {
  path: string;
  bundleId?: string;
}

export function orbitApplication(
  applications: InstalledApplication[],
): InstalledApplication {
  const application = applications.find(
    (application) =>
      application.bundleId === "com.spacemancodes.orbit" &&
      isAbsolute(application.path),
  );
  if (!application)
    throw new Error(
      "Orbit is not installed. Install Orbit and open it once, then refresh.",
    );
  return application;
}

export async function detectConnection(
  applications: InstalledApplication[],
  userHome = homedir(),
): Promise<Connection> {
  const application = orbitApplication(applications);
  const resources = join(application.path, "Contents", "Resources", "build");
  const command = join(resources, "php", "php");
  const artisan = join(resources, "app", "artisan");
  try {
    const [php, entrypoint] = await Promise.all([stat(command), stat(artisan)]);
    if (!php.isFile() || !entrypoint.isFile())
      throw new Error("Missing runtime");
    await Promise.all([
      access(command, constants.X_OK),
      access(artisan, constants.R_OK),
    ]);
  } catch {
    throw new Error(
      "Orbit's bundled runtime is unavailable. Update or reinstall Orbit, then refresh.",
    );
  }

  const data = join(userHome, "Library", "Application Support", "orbit");
  const database = join(data, "database", "database.sqlite");
  const storage = join(data, "storage");
  try {
    const [file, directory] = await Promise.all([
      stat(database),
      stat(storage),
    ]);
    if (!file.isFile() || !directory.isDirectory())
      throw new Error("Missing workspace");
    await Promise.all([
      access(database, constants.R_OK),
      access(storage, constants.R_OK),
    ]);
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "EACCES"
    )
      throw new Error(
        "Raycast cannot read Orbit's workspace. Check its file access permissions, then refresh.",
      );
    throw new Error("Open Orbit once to set up your workspace, then refresh.");
  }

  return {
    command,
    args: [artisan, "mcp:start", "orbit"],
    env: {
      DB_CONNECTION: "sqlite",
      DB_DATABASE: database,
      LARAVEL_STORAGE_PATH: storage,
      NATIVEPHP_RUNNING: "false",
    },
  };
}
