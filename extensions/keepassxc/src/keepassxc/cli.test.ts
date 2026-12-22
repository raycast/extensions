import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { environment, getApplications } from "@raycast/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkCredentials, checkPasswords, createEntry, exportXml, hasPassword } from "./cli";
import { getKeepassxcCliErrorMessage } from "./cli-errors";
import { parseXmlEntries, parseXmlGroups } from "./xml-entries-parser";

vi.mock("@raycast/api", () => import("../../test/support/raycast-api"));
vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));

const DATABASE = path.join(__dirname, "../../test/fixtures/test-database.kdbx");
const PASSWORD = "test";

// a path in a new temporary directory
const tempPath = (name: string) => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keepassxc-")), name);

// the error message shown when unlocking the database, or undefined if it is unlocked
const unlock = (database: string, password: string) =>
  checkCredentials({ path: database, keyFile: "" }, password).then(() => undefined, getKeepassxcCliErrorMessage);

describe("checkCredentials", () => {
  afterEach(() => {
    delete process.env.KPXC_CONFIG;
  });

  it("unlocks with the right password", async () => {
    expect(await unlock(DATABASE, PASSWORD)).toBeUndefined();
  });

  it("rejects a wrong password", async () => {
    expect(await unlock(DATABASE, "wrong")).toBe("Invalid Credentials");
  });

  it("shortens the known errors", async () => {
    expect(await unlock("/missing.kdbx", PASSWORD)).toBe("Database not found");
    expect(await unlock(path.join(__dirname, "../../package.json"), PASSWORD)).toBe("Invalid Database");
    const withKeyFile = checkCredentials({ path: DATABASE, keyFile: "/missing.key" }, PASSWORD);
    expect(await withKeyFile.catch(getKeepassxcCliErrorMessage)).toBe("Key file not found");
  });

  it("shows the CLI's error for a damaged database", async () => {
    const damaged = tempPath("damaged.kdbx");
    fs.writeFileSync(damaged, fs.readFileSync(DATABASE).subarray(0, 300));
    expect(await unlock(damaged, PASSWORD)).toBe("Error while reading the database: No root group");
  });

  it("reads the CLI's errors whatever the language of KeePassXC", async () => {
    const config = tempPath("keepassxc.ini");
    fs.writeFileSync(config, "[GUI]\nLanguage=fr\n");
    process.env.KPXC_CONFIG = config;
    expect(await unlock(DATABASE, PASSWORD)).toBeUndefined();
    expect(await unlock(DATABASE, "wrong")).toBe("Invalid Credentials");
  });

  it("creates the CLI's config, in English, when it is missing", async () => {
    const supportPath = environment.supportPath;
    const config = tempPath("keepassxc-cli.ini");
    environment.supportPath = path.dirname(config);
    try {
      expect(await unlock(DATABASE, PASSWORD)).toBeUndefined();
      expect(fs.readFileSync(config, "utf8")).toContain("Language=en_US");
    } finally {
      environment.supportPath = supportPath;
    }
  });
});

describe("hasPassword", () => {
  it("is true for a database with a password", async () => {
    expect(await hasPassword({ path: DATABASE, keyFile: "" })).toBe(true);
  });

  it("rejects when the database can't be opened", async () => {
    await expect(hasPassword({ path: "/missing.kdbx", keyFile: "" })).rejects.toThrow("Failed to open database file");
  });

  it("is false for a database with a key file only", async () => {
    const database = tempPath("key-file-only.kdbx");
    const keyFile = tempPath("key-file-only.key");
    execFileSync("keepassxc-cli", ["db-create", "-q", "--set-key-file", keyFile, database]);
    expect(await hasPassword({ path: database, keyFile })).toBe(false);
  });
});

describe("exportXml", () => {
  it("exports the entries of the database", async () => {
    const xml = await exportXml({ path: DATABASE, keyFile: "" }, PASSWORD);
    expect(parseXmlEntries(xml).map(({ title }) => title)).toContain("Root Entry");
  });
});

describe("createEntry", () => {
  // a copy of the database, as the tests change it
  const copyDatabase = () => {
    const database = { path: tempPath("test-database.kdbx"), keyFile: "" };
    fs.copyFileSync(DATABASE, database.path);
    return database;
  };
  const fields = { title: "GitHub", username: "user", password: "secret", url: "https://github.com" };

  it("creates an entry in a new nested group", async () => {
    const database = copyDatabase();
    await createEntry(database, PASSWORD, ["Work"], { ...fields, group: "Work/Servers/Linux" });
    const xml = await exportXml(database, PASSWORD);
    expect(parseXmlGroups(xml).map(({ path }) => path)).toEqual(
      expect.arrayContaining(["Work/Servers", "Work/Servers/Linux"]),
    );
    expect(parseXmlEntries(xml)).toContainEqual(expect.objectContaining({ ...fields, group: "Work/Servers/Linux" }));
  });

  it("rejects a title already in the group", async () => {
    const database = copyDatabase();
    const created = createEntry(database, PASSWORD, [], { ...fields, title: "Root Entry", group: "" });
    expect(await created.catch(getKeepassxcCliErrorMessage)).toBe("Entry already exists");
  });
});

describe("checkPasswords", () => {
  it("unlocks the databases whose password is valid, and reports the others", async () => {
    const valid = { name: "test", path: DATABASE, keyFile: "", hasPassword: true };
    const missing = { name: "missing", path: "/missing.kdbx", keyFile: "", hasPassword: true };
    const passwords = { [valid.path]: PASSWORD, [missing.path]: PASSWORD };
    expect(await checkPasswords([valid, missing], passwords)).toEqual({
      unlocked: [valid],
      failed: [{ database: missing, error: expect.any(Error), message: "Database not found" }],
    });
  });
});

describe("findApplication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // a new module, whose CLI isn't found yet
    vi.resetModules();
  });

  it("finds the CLI once, even for simultaneous calls", async () => {
    const { checkCredentials } = await import("./cli");
    const database = { path: DATABASE, keyFile: "" };
    await Promise.all([checkCredentials(database, PASSWORD), checkCredentials(database, PASSWORD)]);
    await checkCredentials(database, PASSWORD);
    expect(getApplications).toHaveBeenCalledTimes(1);
  });

  it("looks KeePassXC up again once it can't be run (e.g. moved)", async () => {
    const { checkCredentials } = await import("./cli");
    vi.mocked(getApplications).mockResolvedValueOnce([
      { name: "KeePassXC", path: "/missing/KeePassXC.app", bundleId: "org.keepassxc.keepassxc" },
    ]);
    const database = { path: DATABASE, keyFile: "" };
    expect(await checkCredentials(database, PASSWORD).catch(getKeepassxcCliErrorMessage)).toBe("KeePassXC not found");
    expect(await checkCredentials(database, PASSWORD)).toBeUndefined();
    expect(getApplications).toHaveBeenCalledTimes(2);
  });

  it("rejects when KeePassXC isn't installed", async () => {
    const { checkCredentials } = await import("./cli");
    vi.mocked(getApplications).mockResolvedValueOnce([]);
    const unlocked = checkCredentials({ path: DATABASE, keyFile: "" }, PASSWORD);
    expect(await unlocked.catch(getKeepassxcCliErrorMessage)).toBe("KeePassXC not found");
  });
});

describe("on Windows", () => {
  const platform = process.platform;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    Object.defineProperty(process, "platform", { value: "win32" });
  });

  afterEach(() => {
    Object.defineProperty(process, "platform", { value: platform });
  });

  // the default installation path doesn't exist on macOS, where the tests run
  it("runs the CLI of the default KeePassXC installation", async () => {
    const { checkCredentials } = await import("./cli");
    const unlocked = checkCredentials({ path: DATABASE, keyFile: "" }, PASSWORD);
    expect(await unlocked.catch(getKeepassxcCliErrorMessage)).toBe("KeePassXC not found");
    expect(getApplications).not.toHaveBeenCalled();
  });
});
