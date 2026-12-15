import { getPreferenceValues } from "@raycast/api";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  escapeAssuan,
  forgetPinentryMasterPassword,
  getMasterPasswordFromPinentry,
  getPinentryEntry,
  PinentryCancelledError,
  unescapeAssuan,
} from "~/utils/pinentry";

// Same patterns pinentry-touchid uses to build the Keychain label (Go regexes don't match across lines)
const PINENTRY_EMAIL_REGEX = /"(.*<(.*)>)"/;
const PINENTRY_KEY_ID_REGEX = /ID (.*),/;

describe("getPinentryEntry", () => {
  const identity = { email: "User@Example.com", serverUrl: "https://vault.example.com" };

  it("builds a description that pinentry-touchid can parse into the expected Keychain label", () => {
    const entry = getPinentryEntry(identity);

    const emailMatch = entry.description.match(PINENTRY_EMAIL_REGEX);
    const keyIdMatch = entry.description.match(PINENTRY_KEY_ID_REGEX);
    expect(emailMatch).not.toBeNull();
    expect(keyIdMatch).not.toBeNull();

    const [, nameWithEmail = "", email] = emailMatch as RegExpMatchArray;
    const name = nameWithEmail.split(" <")[0];
    const keyId = (keyIdMatch as RegExpMatchArray)[1];

    expect(keyId).toHaveLength(16);
    expect(`${name} <${email}> (${keyId})`).toBe(entry.keychainLabel);
    expect(entry.keyInfo.split("/")).toHaveLength(2);
  });

  it("is stable per account and server, and differs between them", () => {
    expect(getPinentryEntry(identity)).toEqual(getPinentryEntry({ ...identity, email: "user@example.com " }));
    expect(getPinentryEntry(identity).keyId).not.toBe(getPinentryEntry({ ...identity, serverUrl: null }).keyId);
    expect(getPinentryEntry(identity).keyId).not.toBe(getPinentryEntry({ ...identity, email: "a@b.c" }).keyId);
  });
});

describe("Assuan escaping", () => {
  it("round-trips percent signs and newlines", () => {
    const value = "100% secret\r\npassword";
    expect(escapeAssuan(value)).toBe("100%25 secret%0D%0Apassword");
    expect(unescapeAssuan(escapeAssuan(value))).toBe(value);
  });
});

// These tests spawn a `#!/bin/sh` fake pinentry, which Windows can't execute (pinentry-touchid is macOS-only anyway)
const describeOnUnix = process.platform === "win32" ? describe.skip : describe;

describeOnUnix("getMasterPasswordFromPinentry", () => {
  let dir: string;
  const getPreferenceValuesMock = getPreferenceValues as jest.Mock;

  function createFakePinentry(getPinResponse: string) {
    const path = join(dir, "pinentry-touchid");
    writeFileSync(
      path,
      [
        "#!/bin/sh",
        'echo "OK Pleased to meet you"',
        'while IFS= read -r line; do case "$line" in',
        `  GETPIN) printf '%s\\n' ${getPinResponse};;`,
        "  BYE) echo OK; exit 0;;",
        "  *) echo OK;;",
        "esac; done",
      ].join("\n")
    );
    chmodSync(path, 0o755);
    const defaultPreferences = getPreferenceValuesMock.getMockImplementation()?.();
    getPreferenceValuesMock.mockReturnValue({ ...defaultPreferences, pinentryTouchIdPath: path });
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "pinentry-test-"));
  });

  afterEach(() => {
    getPreferenceValuesMock.mockReset();
    rmSync(dir, { recursive: true, force: true });
  });

  const identity = { email: "user@example.com" };

  it("returns the decoded PIN", async () => {
    createFakePinentry(`"S PASSWORD_FROM_CACHE" "D pa%25ss%0Aword" "OK"`);
    await expect(getMasterPasswordFromPinentry(identity)).resolves.toBe("pa%ss\nword");
  });

  it("treats an empty response (failed Touch ID) as cancelled", async () => {
    createFakePinentry(`"OK"`);
    await expect(getMasterPasswordFromPinentry(identity)).rejects.toBeInstanceOf(PinentryCancelledError);
  });

  it("treats a cancel error as cancelled", async () => {
    createFakePinentry(`"ERR 83886179 Operation cancelled <Pinentry>"`);
    await expect(getMasterPasswordFromPinentry(identity)).rejects.toBeInstanceOf(PinentryCancelledError);
  });
});

const describeOnMacOS = process.platform === "darwin" ? describe : describe.skip;

describeOnMacOS("forgetPinentryMasterPassword", () => {
  it("succeeds when nothing is stored for the account", async () => {
    const identity = { email: `nobody-${Date.now()}@raycast-bitwarden.test` };
    await expect(forgetPinentryMasterPassword(identity)).resolves.toBeUndefined();
  });
});
