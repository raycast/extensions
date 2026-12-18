import { describe, expect, it } from "vitest";
import {
  getPrimarySecretField,
  getTotpField,
  getUrlField,
  getUsernameField,
  normalizeItemType,
  parseGenerateOutput,
  parseItemDetailOutput,
  parseItemListOutput,
  parseWhoamiOutput,
} from "../src/lib/parsers";
import { NordPassCliError } from "../src/lib/types";

describe("normalizeItemType", () => {
  it("normalizes all supported NordPass CLI item types and aliases", () => {
    expect(normalizeItemType("password")).toBe("password");
    expect(normalizeItemType("note")).toBe("note");
    expect(normalizeItemType("secure_note")).toBe("note");
    expect(normalizeItemType("card")).toBe("card");
    expect(normalizeItemType("credit_card")).toBe("card");
    expect(normalizeItemType("identity")).toBe("identity");
    expect(normalizeItemType("personal_info")).toBe("identity");
    expect(normalizeItemType("passkey")).toBe("passkey");
    expect(normalizeItemType("document")).toBe("document");
    expect(normalizeItemType("api_credential")).toBe("api_credential");
    expect(normalizeItemType("server")).toBe("server");
    expect(normalizeItemType("database")).toBe("database");
    expect(normalizeItemType("ssh_key")).toBe("ssh_key");
    expect(normalizeItemType("something_future")).toBe("unknown");
  });
});

describe("parseWhoamiOutput", () => {
  it("parses exact np whoami --format json response", () => {
    const status = parseWhoamiOutput(
      JSON.stringify({
        authenticated: false,
        sessionValid: false,
        email: null,
        vaultUnlocked: false,
        environment: "production",
      }),
    );

    expect(status).toEqual({
      authenticated: false,
      sessionValid: false,
      email: null,
      vaultUnlocked: false,
      environment: "production",
    });
  });

  it("throws NordPassCliError on malformed JSON", () => {
    expect(() => parseWhoamiOutput("not-json")).toThrow(NordPassCliError);
  });
});

describe("parseItemListOutput", () => {
  it("parses a bare JSON array with mixed snake_case and camelCase keys", () => {
    const items = parseItemListOutput(
      JSON.stringify([
        {
          id: "id-1",
          title: "GitHub",
          type: "password",
          username: "hayk",
          url: "https://github.com",
          folder_name: "Work",
        },
        {
          uuid: "id-2",
          name: "Corp API",
          type: "api_credential",
          baseUrl: "https://api.example.com",
          folderName: "Engineering",
        },
        {
          id: "id-3",
          title: "Visa",
          type: "card",
          cardholder: "Hayk Safaryan",
        },
        {
          id: "id-4",
          title: "Home Address",
          type: "identity",
          full_name: "Hayk Safaryan",
          email: "hayk@example.com",
        },
      ]),
    );

    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({
      id: "id-1",
      title: "GitHub",
      type: "password",
      username: "hayk",
      url: "https://github.com",
      folder: "Work",
    });
    expect(items[1]).toMatchObject({
      id: "id-2",
      title: "Corp API",
      type: "api_credential",
      url: "https://api.example.com",
      folder: "Engineering",
    });
    expect(items[2]).toMatchObject({
      id: "id-3",
      title: "Visa",
      type: "card",
      username: "Hayk Safaryan",
    });
    expect(items[3]).toMatchObject({
      id: "id-4",
      title: "Home Address",
      type: "identity",
      username: "hayk@example.com",
    });
  });

  it("handles wrapped { items: [...] } and { data: [...] } payloads", () => {
    const fromItems = parseItemListOutput(JSON.stringify({ items: [{ id: "1", title: "A", type: "note" }] }));
    const fromData = parseItemListOutput(JSON.stringify({ data: [{ id: "2", title: "B", type: "server" }] }));

    expect(fromItems.map((i) => i.id)).toEqual(["1"]);
    expect(fromData.map((i) => i.id)).toEqual(["2"]);
  });

  it("defaults missing title to Untitled", () => {
    const items = parseItemListOutput(JSON.stringify([{ id: "9", type: "document" }]));
    expect(items[0].title).toBe("Untitled");
  });
});

describe("parseItemDetailOutput", () => {
  it("parses password item with custom fields and preserves unknown extras", () => {
    const detail = parseItemDetailOutput(
      JSON.stringify({
        item: {
          id: "pw-1",
          title: "GitHub",
          type: "password",
          username: "hayk@example.com",
          password: "secret-password",
          url: "https://github.com/login",
          totp: "123456",
          note: "Recovery note",
          folder: "Work",
          custom_fields: [
            { label: "Team", value: "Platform", type: "text" },
            { label: "Recovery Key", value: "RK-999", hidden: true },
          ],
          environment: "prod",
        },
      }),
    );

    expect(detail.id).toBe("pw-1");
    expect(detail.password).toBe("secret-password");
    expect(detail.totp).toBe("123456");
    expect(detail.note).toBe("Recovery note");

    const byKey = Object.fromEntries(detail.fields.map((f) => [f.label, f]));
    expect(byKey["Username"]).toMatchObject({ value: "hayk@example.com", secret: false });
    expect(byKey["Password"]).toMatchObject({ value: "secret-password", secret: true });
    expect(byKey["TOTP"]).toMatchObject({ value: "123456", secret: true, isTotp: true });
    expect(byKey["URL"]).toMatchObject({ value: "https://github.com/login", secret: false, isUrl: true });
    expect(byKey["Team"]).toMatchObject({ value: "Platform", secret: false });
    expect(byKey["Recovery Key"]).toMatchObject({ value: "RK-999", secret: true });
    expect(byKey["Environment"]).toMatchObject({ value: "prod", secret: false });

    expect(getPrimarySecretField(detail)?.value).toBe("secret-password");
    expect(getUsernameField(detail)?.value).toBe("hayk@example.com");
    expect(getTotpField(detail)?.value).toBe("123456");
    expect(getUrlField(detail)?.value).toBe("https://github.com/login");
  });

  it("marks card number, cvc/cvv, and pin as secret", () => {
    const card = parseItemDetailOutput(
      JSON.stringify({
        id: "c-1",
        title: "Corporate Card",
        type: "card",
        cardholder: "Hayk",
        number: "4111111111111111",
        expiry: "12/29",
        cvc: "456",
        pin: "9988",
        zip: "10001",
      }),
    );

    const byLabel = Object.fromEntries(card.fields.map((f) => [f.label, f]));
    expect(byLabel["Card Number"]).toMatchObject({ value: "4111111111111111", secret: true });
    expect(byLabel["CVC"]).toMatchObject({ value: "456", secret: true });
    expect(byLabel["PIN"]).toMatchObject({ value: "9988", secret: true });
    expect(byLabel["Expiry"]).toMatchObject({ value: "12/29", secret: false });
    expect(getPrimarySecretField(card)?.label).toBe("Card Number");
  });

  it("marks note content as secret on secure note items", () => {
    const note = parseItemDetailOutput(
      JSON.stringify({
        id: "n-1",
        title: "Safe Combo",
        type: "note",
        note: "12-34-56",
      }),
    );

    expect(note.fields[0]).toMatchObject({ label: "Note", value: "12-34-56", secret: true });
    expect(getPrimarySecretField(note)?.value).toBe("12-34-56");
  });

  it("supports api_credential, server, database, ssh_key, passkey, and document", () => {
    const api = parseItemDetailOutput(
      JSON.stringify({
        id: "a-1",
        title: "OpenAI",
        type: "api_credential",
        credential: "sk-test",
        credential_type: "api_key",
        base_url: "https://api.openai.com",
      }),
    );
    expect(getPrimarySecretField(api)).toMatchObject({ value: "sk-test", secret: true });

    const server = parseItemDetailOutput(
      JSON.stringify({
        id: "s-1",
        title: "Bastion",
        type: "server",
        url: "https://bastion.internal",
        username: "admin",
        password: "pw",
        admin_url: "https://admin.internal",
        admin_username: "root",
        admin_password: "rpw",
      }),
    );
    expect(server.fields.find((f) => f.label === "Admin Password")?.secret).toBe(true);

    const db = parseItemDetailOutput(
      JSON.stringify({
        id: "d-1",
        title: "Prod Postgres",
        type: "database",
        database_type: "postgresql",
        server: "db.internal",
        port: 5432,
        database: "app",
        username: "appuser",
        password: "dbpassword",
      }),
    );
    expect(db.fields.find((f) => f.label === "Port")?.value).toBe("5432");
    expect(getPrimarySecretField(db)?.value).toBe("dbpassword");

    const ssh = parseItemDetailOutput(
      JSON.stringify({
        id: "ssh-1",
        title: "Deploy Key",
        type: "ssh_key",
        private_key: "-----BEGIN OPENSSH PRIVATE KEY-----",
        passphrase: "ssh-pass",
      }),
    );
    expect(getPrimarySecretField(ssh)).toMatchObject({ label: "Private Key", secret: true });
    expect(ssh.fields.find((f) => f.label === "Passphrase")?.secret).toBe(true);

    const passkey = parseItemDetailOutput(
      JSON.stringify({ id: "pk-1", title: "Google Passkey", type: "passkey", username: "hayk@gmail.com" }),
    );
    expect(passkey.type).toBe("passkey");

    const doc = parseItemDetailOutput(
      JSON.stringify({ id: "doc-1", title: "Passport", type: "document", document_number: "AB123456" }),
    );
    expect(doc.type).toBe("document");
    expect(doc.fields.find((f) => f.label === "Document Number")?.value).toBe("AB123456");
  });

  it("emits URL fields from urls array when no top-level url is present", () => {
    const item = parseItemDetailOutput(
      JSON.stringify({
        id: "pw-urls",
        title: "Multi URL",
        type: "password",
        urls: ["https://one.example.com", "https://two.example.com"],
      }),
    );

    expect(getUrlField(item)?.value).toBe("https://one.example.com");
    expect(item.fields.filter((f) => f.isUrl).map((f) => f.value)).toEqual([
      "https://one.example.com",
      "https://two.example.com",
    ]);
  });

  it("marks common secret custom/extra keys as secret even without hidden flag", () => {
    const item = parseItemDetailOutput(
      JSON.stringify({
        id: "pw-secrets",
        title: "Service",
        type: "password",
        api_key: "sk-123",
        my_api_key: "sk-extra",
        backup_code: "999-888",
        public_key: "ssh-ed25519 AAAA...",
        custom_fields: [
          { label: "Recovery Key", value: "RK-1" },
          { label: "Access Key", value: "AK-1" },
          { label: "SSN", value: "000-00-0000" },
          { label: "Note Color", value: "blue" },
        ],
      }),
    );

    const byLabel = Object.fromEntries(item.fields.map((f) => [f.label, f]));
    expect(byLabel["Credential"].secret).toBe(true);
    expect(byLabel["My Api Key"].secret).toBe(true);
    expect(byLabel["Backup Code"].secret).toBe(true);
    expect(byLabel["Public Key"].secret).toBe(false);
    expect(byLabel["Recovery Key"].secret).toBe(true);
    expect(byLabel["Access Key"].secret).toBe(true);
    expect(byLabel["SSN"].secret).toBe(true);
    expect(byLabel["Note Color"].secret).toBe(false);
  });

  it("rejects empty detail objects missing an id", () => {
    expect(() => parseItemDetailOutput("{}")).toThrow(NordPassCliError);
  });

  it("rejects consent prompt text in parseGenerateOutput", () => {
    expect(() => parseGenerateOutput("◆  Share usage data?\nType Yes / No")).toThrow(NordPassCliError);
  });
});

describe("parseGenerateOutput", () => {
  it("parses single password and passphrase JSON objects", () => {
    expect(parseGenerateOutput(JSON.stringify({ password: "abc" }))).toEqual(["abc"]);
    expect(parseGenerateOutput(JSON.stringify({ passphrase: "one-two-three-four" }))).toEqual(["one-two-three-four"]);
  });

  it("parses array JSON responses returned by --count N", () => {
    expect(parseGenerateOutput(JSON.stringify([{ password: "p1" }, { password: "p2" }]))).toEqual(["p1", "p2"]);
    expect(parseGenerateOutput(JSON.stringify([{ passphrase: "a-b-c" }, { passphrase: "d-e-f" }]))).toEqual([
      "a-b-c",
      "d-e-f",
    ]);
  });

  it("handles plain newline-delimited fallback", () => {
    expect(parseGenerateOutput("line1\nline2\n")).toEqual(["line1", "line2"]);
  });
});
