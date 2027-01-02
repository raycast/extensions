import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { execa } from "execa";
import { Bitwarden } from "~/api/bitwarden";
import { Item } from "~/types/vault";
import { SendType } from "~/types/send";
import { NotLoggedInError } from "~/utils/errors";

jest.mock("execa", () => ({ execa: jest.fn() }));

const execaMock = execa as unknown as jest.Mock;
const decode = (encoded: string) => JSON.parse<any>(Buffer.from(encoded, "base64").toString());

describe("CLI processes started by write commands", () => {
  let bitwarden: Bitwarden;

  beforeEach(async () => {
    // any existing file passes the CLI binary check
    const preferences = { ...getPreferenceValues<AllPreferences>(), cliPath: process.execPath, serverUrl: "" };
    jest.mocked(getPreferenceValues).mockReturnValue(preferences);
    execaMock.mockResolvedValue({ stdout: "{}", stderr: "" });
    bitwarden = await new Bitwarden().initialize();
    execaMock.mockClear();
  });

  const startedCommands = () => execaMock.mock.calls.map(([, args]) => args as string[]);

  it("only supplies API credentials for login and a master password for unlock", async () => {
    await bitwarden.login();
    execaMock.mockResolvedValueOnce({ stdout: "session", stderr: "" });
    await bitwarden.unlock("fixture-password");
    await bitwarden.status();
    const [login, unlock, status] = execaMock.mock.calls;
    expect(login[2].env).toMatchObject({ BW_CLIENTID: "client-id", BW_CLIENTSECRET: "client-secret" });
    expect(unlock[2].env).not.toHaveProperty("BW_CLIENTSECRET");
    expect(unlock[2].env.BW_PASSWORD).toBe("fixture-password");
    expect(unlock[1]).not.toContain("fixture-password");
    expect(status[2].env).not.toHaveProperty("BW_PASSWORD");
    expect(status[2].env).not.toHaveProperty("BW_CLIENTSECRET");
    expect(status[2].env.BW_SESSION).toBe("session");
  });

  it("creates a login with a single process", async () => {
    await bitwarden.createLoginItem({ name: "Señal €", password: "p", folderId: null, uri: "https://a.com" });

    const [args, ...others] = startedCommands();
    expect(others).toEqual([]);
    expect(args).toEqual(["create", "item"]);
    expect(decode(execaMock.mock.calls[0][2].input)).toEqual({
      type: 1,
      name: "Señal €",
      folderId: null,
      notes: null,
      favorite: false,
      reprompt: 0,
      fields: [],
      passwordHistory: [],
      login: { username: null, password: "p", totp: null, uris: [{ match: null, uri: "https://a.com" }] },
    });
  });

  it("creates a folder with a single process", async () => {
    await bitwarden.createFolder("Work");

    const [args, ...others] = startedCommands();
    expect(others).toEqual([]);
    expect(args).toEqual(["create", "folder"]);
    expect(decode(execaMock.mock.calls[0][2].input)).toEqual({ name: "Work" });
  });

  it("edits an item without an encode process", async () => {
    execaMock.mockResolvedValue({ stdout: JSON.stringify({ id: "1", name: "old", key: "kept" }), stderr: "" });
    await bitwarden.editItem("1", (current) => ({ ...current, name: "new" }) as Item);

    expect(startedCommands()).toEqual([
      ["get", "item", "1"],
      ["edit", "item", "1"],
    ]);
    expect(decode(execaMock.mock.calls[1][2].input)).toEqual({ id: "1", name: "new", key: "kept" });
  });

  it("creates and edits a Send without an encode process", async () => {
    const values = { type: SendType.Text, name: "Note" } as Parameters<Bitwarden["createSend"]>[0];
    await bitwarden.createSend(values);
    await bitwarden.editSend(values);

    const [template, create, edit, ...others] = startedCommands();
    expect(others).toEqual([]);
    expect(template).toEqual(["get", "template", "send.text"]);
    expect(create).toEqual(["send", "create"]);
    expect(decode(execaMock.mock.calls[1][2].input)).toMatchObject(values);
    expect(edit).toEqual(["send", "edit"]);
    expect(decode(execaMock.mock.calls[2][2].input)).toEqual(values);
  });

  it.each([
    ["locked", []],
    ["unauthenticated", []],
    ["unlocked", [["lock"]]],
  ])("when the last saved status is %s, locking on launch starts %j", async (status, expected) => {
    const onLock = jest.fn();
    bitwarden.setActionListener("lock", onLock);
    jest.mocked(LocalStorage.getItem).mockResolvedValueOnce(status);
    await bitwarden.lock({ reason: "Timeout", immediate: true, skipIfLocked: true });

    expect(startedCommands()).toEqual(expected);
    expect(onLock).toHaveBeenCalledWith("Timeout");
  });

  it("does not skip locking when a session token exists despite a stale saved status", async () => {
    bitwarden.setSessionToken("fixture-token");
    jest.mocked(LocalStorage.getItem).mockResolvedValue("locked");
    await bitwarden.lock({ immediate: true, skipIfLocked: true });
    expect(startedCommands()).toEqual([["lock"]]);
    jest.mocked(LocalStorage.getItem).mockReset();
  });

  it("locks directly when no saved vault status exists", async () => {
    jest.mocked(LocalStorage.getItem).mockResolvedValueOnce(undefined);
    await bitwarden.lock({ immediate: true, skipIfLocked: true });
    expect(startedCommands()).toEqual([["lock"]]);
  });

  it("always locks when not asked to skip", async () => {
    await bitwarden.lock();
    expect(startedCommands()).toEqual([["lock"]]);
  });

  it("reports that login is needed from the unlock command itself", async () => {
    execaMock.mockRejectedValueOnce(Object.assign(new Error("failed"), { stderr: "You are not logged in." }));
    const { error } = await bitwarden.unlock("password");

    expect(error).toBeInstanceOf(NotLoggedInError);
    expect(startedCommands()).toHaveLength(1);
  });
});
