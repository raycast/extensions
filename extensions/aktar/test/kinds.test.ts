import { describe, expect, it } from "vitest";
import {
  aKindName,
  canBrowse,
  canDeleteAfter,
  canDeleteFiles,
  canMakeTemporaryLinks,
  canMove,
  capabilitiesOf,
  hasKeys,
  isOnThisDevice,
  kindName,
  destinationLabel,
  isUnsupportedByDestination,
  providerText,
  storageName,
} from "../src/lib/kinds";

const conflict = (message: string, status = 409) => Object.assign(new Error(message), { status });

describe("destination kinds", () => {
  it("only S3 makes temporary links and deletes after a while when Aktar doesn't say", () => {
    expect(canMakeTemporaryLinks({ kind: "s3" })).toBe(true);
    expect(canDeleteAfter({ kind: "s3" })).toBe(true);
    for (const kind of ["webdav", "sftp", "ftp", "scp", "github", "pcloud", "local", "http", "immich"]) {
      expect(canMakeTemporaryLinks({ kind })).toBe(false);
      expect(canDeleteAfter({ kind })).toBe(false);
    }
  });

  it("gives a kind it doesn't know nothing it could get wrong", () => {
    const unknown = capabilitiesOf({ kind: "ipfs" });
    expect([unknown.keys, unknown.list, unknown.temporaryLinks, unknown.expiryRules, unknown.keyLinks]).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(canBrowse({ kind: "ipfs" })).toBe(false);
  });

  it("goes by what Aktar says over the kind", () => {
    expect(canMakeTemporaryLinks({ kind: "ipfs", capabilities: { temporaryLinks: true } })).toBe(true);
    expect(canMakeTemporaryLinks({ kind: "s3", capabilities: { temporaryLinks: false } })).toBe(false);
    expect(canDeleteFiles({ kind: "scp", capabilities: { delete: false } })).toBe(false);
  });

  it("knows which kinds can be browsed, moved and keyed", () => {
    expect(canBrowse({ kind: "scp" })).toBe(false);
    expect(hasKeys({ kind: "scp" })).toBe(true);
    expect(canMove({ kind: "scp" })).toBe(false);
    expect(canBrowse({ kind: "ftp" })).toBe(true);
    expect(canMove({ kind: "github" })).toBe(true);
    expect(hasKeys({ kind: "immich" })).toBe(false);
    expect(capabilitiesOf({ kind: "pcloud" }).keyLinks).toBe(false);
  });

  it("names the kind next to the provider, once", () => {
    expect(providerText({ kind: "s3", provider: "cloudflareR2", providerName: "Cloudflare R2" })).toBe(
      "Cloudflare R2 · S3",
    );
    expect(providerText({ kind: "webdav", provider: "webdav", providerName: "WebDAV" })).toBe("WebDAV");
    expect(providerText({ kind: "webdav", provider: "nextcloud", providerName: "Nextcloud" })).toBe("Nextcloud");
    expect(aKindName("webdav")).toBe("a WebDAV");
    expect(aKindName("sftp")).toBe("an SFTP");
    expect(aKindName({ kind: "ftp", provider: "ftps" })).toBe("an FTPS");
    expect(aKindName("scp")).toBe("an SCP");
    expect(aKindName("github")).toBe("a GitHub");
    expect(aKindName("immich")).toBe("an Immich");
    expect(kindName("local")).toBe("Folder");
    expect(kindName("pcloud")).toBe("pCloud");
    expect(kindName({ kind: "http", provider: "customHTTP", uploadProvider: "imgur" })).toBe("Imgur");
    expect(kindName({ kind: "http", provider: "customHTTP" })).toBe("Custom Uploader");
  });

  it("knows an upload from another device", () => {
    expect(isOnThisDevice({})).toBe(true);
    expect(isOnThisDevice({ destinationAvailable: false })).toBe(false);
  });

  it("leaves out the bucket WebDAV doesn't have", () => {
    expect(destinationLabel({ name: "Docs", bucket: "files" })).toBe("Docs (files)");
    expect(destinationLabel({ name: "Nextcloud", bucket: "" })).toBe("Nextcloud");
    expect(storageName({ name: "Nextcloud", bucket: "" })).toBe("Nextcloud");
  });

  it("tells a destination that can't do something from other 409s", () => {
    expect(isUnsupportedByDestination(conflict("This destination can't make temporary links."))).toBe(true);
    expect(
      isUnsupportedByDestination(
        conflict("This destination can't delete uploads after a while (its storage has no lifecycle rules)."),
      ),
    ).toBe(true);
    expect(isUnsupportedByDestination(conflict("The upload was cancelled in Aktar."))).toBe(false);
    expect(isUnsupportedByDestination(conflict("This destination can't make temporary links.", 502))).toBe(false);
  });
});
