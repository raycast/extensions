import child_process from "child_process";
import fs from "fs";
import process from "process";
import { environment, getApplications } from "@raycast/api";

import { getEntryPath, getMissingGroups } from "../entries/entry-creation";
import type { Database } from "../storage/database-cache";
import { getKeepassxcCliErrorMessage } from "./cli-errors";
import type { Entry } from "./xml-entries-parser";

/** The lookup of `keepassxc-cli` (`findApplication`), kept until it can't be run */
let keepassxcCli: Promise<string | undefined> | undefined;

/**
 * Spawns the CLI with a config of its own, setting its language to English whatever the
 * language of KeePassXC, so that its messages can be read
 *
 * @param command - The path of the CLI
 * @param args - The arguments of the CLI
 * @returns The spawned process
 */
const spawn = (command: string, args: string[]): child_process.ChildProcessWithoutNullStreams => {
  const config = `${environment.supportPath}/keepassxc-cli.ini`;
  if (!fs.existsSync(config)) fs.writeFileSync(config, "[GUI]\nLanguage=en_US\n");
  return child_process.spawn(command, args, {
    env: { ...process.env, LC_ALL: "en_US.UTF-8", KPXC_CONFIG: config },
  });
};

/**
 * Converts the credentials of a database into options for the KeePassXC CLI
 *
 * The key file is passed with `-k`, and `--no-password` is added if there is no password
 *
 * @param keyFile - The key file path
 * @param password - The password of the database
 * @returns The options
 */
const credentialOptions = (keyFile: string, password: string): string[] => [
  ...(keyFile ? ["-k", keyFile] : []),
  ...(password === "" ? ["--no-password"] : []),
];

/**
 * Converts the password of a database into the input of the KeePassXC CLI, which
 * doesn't ask it if it is empty
 *
 * @param password - The password of the database
 * @returns The lines to write to the CLI's input
 */
const passwordInput = (password: string): string[] => (password === "" ? [] : [password]);

/**
 * Finds `keepassxc-cli`: in the KeePassXC application on macOS, and in
 * `C:\Program Files\KeePassXC` on Windows
 *
 * @returns The path of the CLI, or `undefined` if KeePassXC isn't found
 */
const findApplication = async (): Promise<string | undefined> => {
  if (process.platform === "win32") {
    return "C:\\Program Files\\KeePassXC\\keepassxc-cli.exe";
  } else {
    const installedApplications = await getApplications();
    const apps = installedApplications.filter((application) => application.name === "KeePassXC");
    if (apps.length > 0) {
      return apps[0].path + "/Contents/MacOS/keepassxc-cli";
    }
  }
};

/**
 * Executes `keepassxc-cli` with the given options
 *
 * @param options - The options to pass to `keepassxc-cli`
 * @param input - The lines written to the command's input (e.g. the password of the database)
 * @returns The output of the command. Rejects with its error output if it fails
 */
const execKeepassxcCli = (options: string[], input: string[]): Promise<string> =>
  (keepassxcCli ??= findApplication()).then((path) => {
    return new Promise<string>((resolve, reject) => {
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      const cli = spawn(`${path}`, options);

      for (const line of input) cli.stdin.write(`${line}\n`);
      cli.stdin.end();
      cli.on("error", (error) => {
        // e.g. KeePassXC moved, deleted or not found: it is looked up again by the next call
        keepassxcCli = undefined;
        reject(error);
      });
      cli.stdout.on("data", (chunk) => stdout.push(chunk));
      cli.stderr.on("data", (chunk) => stderr.push(chunk));
      // `close` comes once the outputs are read, unlike `exit`
      cli.on("close", (code) => {
        if (code === 0) {
          // the output ends with a line break (`\r\n` possibly, on Windows), not part of it
          resolve(
            Buffer.concat(stdout)
              .toString()
              .replace(/\r?\n$/, ""),
          );
        } else {
          reject(new Error(Buffer.concat(stderr).toString()));
        }
      });
    });
  });

/**
 * Checks the given credentials to see if they are valid
 *
 * @param database - The database to unlock
 * @param password - The password to unlock the database
 * @returns Rejects with the CLI error if the credentials are invalid
 */
const checkCredentials = (database: Pick<Database, "path" | "keyFile">, password: string): Promise<void> =>
  execKeepassxcCli(
    ["db-info", ...credentialOptions(database.keyFile, password), database.path],
    passwordInput(password),
  ).then(() => undefined);

/**
 * Checks the passwords of several databases at once
 *
 * @param databases - The databases to unlock
 * @param passwords - The passwords to check, by database path
 * @returns The databases whose password is valid, and the others with the message of their error
 */
const checkPasswords = async (
  databases: Database[],
  passwords: Record<string, string>,
): Promise<{ unlocked: Database[]; failed: { database: Database; error: Error; message: string }[] }> => {
  const results = await Promise.allSettled(
    databases.map((database) => checkCredentials(database, passwords[database.path])),
  );
  const unlocked = databases.filter((_, i) => results[i].status === "fulfilled");
  const failed = results.flatMap((result, i) =>
    result.status === "rejected"
      ? [{ database: databases[i], error: result.reason, message: getKeepassxcCliErrorMessage(result.reason) }]
      : [],
  );
  return { unlocked, failed };
};

/**
 * Checks whether a database needs a password, by unlocking it without one
 *
 * @param database - The database to check
 * @returns Whether it needs a password. Rejects if the database can't be opened for
 * another reason (e.g. not a KeePass database, or a missing key file)
 */
const hasPassword = (database: Pick<Database, "path" | "keyFile">): Promise<boolean> =>
  checkCredentials(database, "").then(
    () => false,
    (error: Error) => {
      if (/invalid credentials/i.test(error.message)) return true;
      throw error;
    },
  );

/**
 * Exports a database in the XML format of KeePassXC
 *
 * @param database - The database to export
 * @param password - The password of the database
 * @returns The XML. Rejects if the database can't be opened
 */
const exportXml = (database: Pick<Database, "path" | "keyFile">, password: string): Promise<string> =>
  execKeepassxcCli(
    ["export", ...credentialOptions(database.keyFile, password), "-f", "xml", database.path],
    passwordInput(password),
  );

/** The fields of an entry the CLI can set */
type EntryFields = Pick<Entry, "title" | "username" | "password" | "url">;

/**
 * Runs a CLI command on a database
 *
 * @param command - The command (e.g. `add`)
 * @param database - The database
 * @param password - The password of the database
 * @param args - The options and arguments following the database
 * @param input - The lines written to the command's input after the password of the database
 * @returns The output of the command
 */
const execOnDatabase = (
  command: string,
  database: Pick<Database, "path" | "keyFile">,
  password: string,
  args: string[],
  input: string[] = [],
): Promise<string> =>
  execKeepassxcCli(
    [command, ...credentialOptions(database.keyFile, password), database.path, ...args],
    [...passwordInput(password), ...input],
  );

/**
 * Creates an entry, creating its group first if it doesn't exist
 *
 * The CLI finds entries by their path (`/group/title`), so the title of an entry
 * must be unique in its group (`validateTitle` checks it). The password is passed
 * through the CLI's input, and the fields left empty stay empty
 *
 * @param database - The database
 * @param password - The password of the database
 * @param groupPaths - The paths of the existing groups of the database
 * @param values - The group and fields of the entry
 */
const createEntry = async (
  database: Pick<Database, "path" | "keyFile">,
  password: string,
  groupPaths: string[],
  { group, title, username, url, password: entryPassword }: EntryFields & { group: string },
): Promise<void> => {
  // one level at a time, as `mkdir` doesn't create the parent groups
  for (const missing of getMissingGroups(groupPaths, group)) {
    await execOnDatabase("mkdir", database, password, [`/${missing}`]);
  }
  const options = ["-u", username, "--url", url, "-p", getEntryPath(group, title)];
  await execOnDatabase("add", database, password, options, [entryPassword]);
};

export type { EntryFields };
export { checkCredentials, checkPasswords, createEntry, execKeepassxcCli, exportXml, hasPassword };
