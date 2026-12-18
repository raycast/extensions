import { execFileSync } from "child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  buildRecentInboxQuery,
  findMailDirectory,
  findMessageFile,
  isTransientIndexError,
  mailboxDirectory,
  messageFromEmlx,
  messagesSubdirectory,
  readRecentInboxMail,
} from "./applemail-index";
import { extractCode } from "./utils";

// The fixture index is built with the sqlite3 CLI, which needs `-json` (3.33 or later)
function hasSqliteWithJson(): boolean {
  try {
    const [major, minor] = execFileSync("sqlite3", ["-version"]).toString().split(".").map(Number);
    return major > 3 || (major === 3 && minor >= 33);
  } catch {
    return false;
  }
}
const describeWithSqlite = hasSqliteWithJson() ? describe : describe.skip;

const ACCOUNT = "4D0C2C1E-1111-4222-8333-944455556666";
const EXCHANGE_ACCOUNT = "9E8D7C6B-2222-4333-8444-A55566667777";
const GMAIL_ACCOUNT = "1F2E3D4C-3333-4444-8555-B66677778888";
const STORE = "A1B2C3D4-0000-4000-8000-000000000001";

function emlx(message: string): string {
  const body = message.replace(/\n/g, "\r\n");
  return `${Buffer.byteLength(
    body
  )}\n${body}<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict/></plist>\n`;
}

describe("messagesSubdirectory", () => {
  test("spreads messages by the reversed digits of id / 1000", () => {
    expect(messagesSubdirectory(162111)).toBe(join("Data", "2", "6", "1", "Messages"));
    expect(messagesSubdirectory(1000)).toBe(join("Data", "1", "Messages"));
    expect(messagesSubdirectory(999)).toBe(join("Data", "Messages"));
    expect(messagesSubdirectory(1)).toBe(join("Data", "Messages"));
  });
});

describe("mailboxDirectory", () => {
  test("maps IMAP and Exchange inbox URLs to their folders", () => {
    expect(mailboxDirectory("/Mail/V10", `imap://${ACCOUNT}/INBOX`)).toBe(join("/Mail/V10", ACCOUNT, "INBOX.mbox"));
    expect(mailboxDirectory("/Mail/V10", `ews://${ACCOUNT}/Inbox`)).toBe(join("/Mail/V10", ACCOUNT, "Inbox.mbox"));
  });

  test("maps nested and encoded mailbox names", () => {
    expect(mailboxDirectory("/Mail/V10", `imap://${ACCOUNT}/Work/My%20Inbox`)).toBe(
      join("/Mail/V10", ACCOUNT, "Work.mbox", "My Inbox.mbox")
    );
  });

  test("rejects URLs that would leave the Mail folder", () => {
    expect(mailboxDirectory("/Mail/V10", `imap://${ACCOUNT}/../INBOX`)).toBeUndefined();
    expect(mailboxDirectory("/Mail/V10", `imap://${ACCOUNT}/a%2F..%2Fb`)).toBeUndefined();
    expect(mailboxDirectory("/Mail/V10", "imap://../INBOX")).toBeUndefined();
    expect(mailboxDirectory("/Mail/V10", "not a url")).toBeUndefined();
  });
});

describe("messageFromEmlx", () => {
  test("returns the message without the length line and the trailing property list", () => {
    const message = "Subject: Hi\r\n\r\nYour code is 1234\r\n";
    const file = Buffer.from(emlx("Subject: Hi\n\nYour code is 1234\n"));
    expect(messageFromEmlx(file).toString()).toBe(message);
  });

  test("keeps the rest of the file when the length line is missing", () => {
    expect(messageFromEmlx(Buffer.from("garbage\nSubject: Hi\r\n")).toString()).toBe("Subject: Hi\r\n");
    expect(messageFromEmlx(Buffer.from("no newline")).toString()).toBe("no newline");
  });
});

describe("buildRecentInboxQuery", () => {
  test("interpolates whole numbers only", () => {
    const query = buildRecentInboxQuery(1797580000.9, 10.5);
    expect(query).toContain("m.date_received >= 1797580000");
    expect(query).toContain("limit 10");
    expect(() => buildRecentInboxQuery(NaN)).toThrow();
  });

  test("leaves out known messages in the query, so they don't use up the limit", () => {
    expect(buildRecentInboxQuery(1797580000, 50, [12, 34.5, NaN, 56])).toContain("m.ROWID not in (12, 56)");
    expect(buildRecentInboxQuery(1797580000, 50, [])).not.toContain("not in");
  });
});

describeWithSqlite("reading a Mail folder", () => {
  let home: string;
  let mailDirectory: string;
  const now = Math.floor(Date.now() / 1000);

  function writeMessage(mailbox: string, id: number, content: string, partial = false, account = ACCOUNT) {
    const folders = mailbox.split("/").map((segment) => `${segment}.mbox`);
    const directory = join(mailDirectory, account, ...folders, STORE, messagesSubdirectory(id));
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, `${id}${partial ? ".partial" : ""}.emlx`), emlx(content));
  }

  beforeAll(() => {
    home = mkdtempSync(join(tmpdir(), "2fa-mail-"));
    mailDirectory = join(home, "Library", "Mail", "V10");
    mkdirSync(join(home, "Library", "Mail", "V9"), { recursive: true });
    mkdirSync(join(mailDirectory, "MailData"), { recursive: true });

    const sql = `
      create table mailboxes (ROWID integer primary key, url text);
      create table subjects (ROWID integer primary key, subject text);
      create table addresses (ROWID integer primary key, address text, comment text);
      create table labels (message_id integer, mailbox_id integer);
      create table messages (ROWID integer primary key, subject integer, sender integer, date_received integer, mailbox integer, deleted integer default 0, read integer default 0);
      insert into mailboxes values (1, 'imap://${ACCOUNT}/INBOX'), (2, 'ews://${EXCHANGE_ACCOUNT}/Inbox'), (3, 'imap://${ACCOUNT}/Sent'), (4, 'imap://${GMAIL_ACCOUNT}/INBOX'), (5, 'imap://${GMAIL_ACCOUNT}/%5BGmail%5D/All%20Mail');
      insert into subjects values (1, 'Your sign-in code'), (2, 'Ihr Bestätigungscode'), (3, 'Sent code'), (4, 'Old code'), (5, 'Not downloaded'), (6, 'Gmail code');
      insert into addresses values (1, 'no-reply@example.com', 'Example'), (2, 'service@example.de', ''), (3, null, 'No Address');
      insert into messages (ROWID, subject, sender, date_received, mailbox, deleted) values
        (162111, 1, 1, ${now - 30}, 1, 0),
        (2500, 2, 2, ${now - 60}, 2, 0),
        (162112, 3, 1, ${now - 20}, 3, 0),
        (162113, 4, 1, ${now - 7200}, 1, 0),
        (162114, 1, 1, ${now - 10}, 1, 1),
        (162115, 5, 1, ${now - 5}, 1, 0),
        (3001, 6, 1, ${now - 40}, 5, 0),
        (3002, 6, 1, ${now - 45}, 5, 0);
      insert into labels values (3001, 4), (3001, 5), (3002, 5);
    `;
    execFileSync("sqlite3", [join(mailDirectory, "MailData", "Envelope Index"), sql]);

    writeMessage(
      "INBOX",
      162111,
      [
        "From: Example <no-reply@example.com>",
        "Subject: Your sign-in code",
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=utf-8",
        "Content-Transfer-Encoding: quoted-printable",
        "",
        "Your verification code is: 482913=",
        ". It expires in 10 minutes.",
        "",
      ].join("\n")
    );
    writeMessage(
      "Inbox",
      2500,
      [
        "From: service@example.de",
        "Subject: =?utf-8?q?Ihr_Best=C3=A4tigungscode?=",
        "MIME-Version: 1.0",
        'Content-Type: multipart/alternative; boundary="b"',
        "",
        "--b",
        "Content-Type: text/html; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        Buffer.from("<html><body><p>Dein Code lautet: <b>4829</b></p></body></html>").toString("base64"),
        "--b--",
        "",
      ].join("\n"),
      true,
      EXCHANGE_ACCOUNT
    );
    writeMessage("[Gmail]/All Mail", 3001, "Subject: Gmail code\n\nYour code is 777777\n", false, GMAIL_ACCOUNT);
    writeMessage("[Gmail]/All Mail", 3002, "Subject: Gmail code\n\nYour code is 888888\n", false, GMAIL_ACCOUNT);
    writeMessage("Sent", 162112, "Subject: Sent code\n\nYour code is 111111\n");
    writeMessage("INBOX", 162113, "Subject: Old code\n\nYour code is 222222\n");
    writeMessage("INBOX", 162114, "Subject: Deleted\n\nYour code is 333333\n");
  });

  afterAll(() => rmSync(home, { recursive: true, force: true }));

  test("finds the newest Mail folder that has an index", () => {
    expect(findMailDirectory(home)).toBe(mailDirectory);
    expect(findMailDirectory(join(home, "missing"))).toBeUndefined();
  });

  test("finds full and partial message files", async () => {
    expect(await findMessageFile(join(mailDirectory, ACCOUNT, "INBOX.mbox"), 162111)).toMatch(/162111\.emlx$/);
    expect(await findMessageFile(join(mailDirectory, EXCHANGE_ACCOUNT, "Inbox.mbox"), 2500)).toMatch(
      /2500\.partial\.emlx$/
    );
    expect(await findMessageFile(join(mailDirectory, ACCOUNT, "INBOX.mbox"), 162115)).toBeUndefined();
  });

  test("reads recent inbox mail of every account, newest first", async () => {
    const mails = await readRecentInboxMail(mailDirectory, new Date((now - 600) * 1000), new Set());

    expect(mails.map((mail) => mail.id)).toEqual(["162111", "3001", "2500"]);
    expect(mails[0]).toMatchObject({ subject: "Your sign-in code", sender: "Example <no-reply@example.com>" });
    expect(mails[0].date.getTime()).toBe((now - 30) * 1000);
    expect(extractCode(mails[0].text ?? "")).toBe("482913");
    expect(mails[2]).toMatchObject({ subject: "Ihr Bestätigungscode", sender: "service@example.de" });
    expect(mails[2].html).toContain("<b>4829</b>");
  });

  test("reads Gmail inbox mail that is stored under All Mail with an inbox label", async () => {
    const mails = await readRecentInboxMail(mailDirectory, new Date((now - 600) * 1000), new Set(["162111", "2500"]));
    const gmail = mails.find((mail) => mail.id === "3001");
    expect(gmail).toMatchObject({ subject: "Gmail code" });
    expect(extractCode(gmail?.text ?? "")).toBe("777777");
    expect(mails.map((mail) => mail.id)).not.toContain("3002");
  });

  test("leaves out read mail when asked to", async () => {
    const index = join(mailDirectory, "MailData", "Envelope Index");
    execFileSync("sqlite3", [index, "update messages set read = 1 where ROWID = 162111;"]);
    try {
      const cutoff = new Date((now - 600) * 1000);
      const unread = await readRecentInboxMail(mailDirectory, cutoff, new Set(), { unreadOnly: true });
      expect(unread.map((mail) => mail.id)).toEqual(["3001", "2500"]);
      const all = await readRecentInboxMail(mailDirectory, cutoff, new Set());
      expect(all.map((mail) => mail.id)).toEqual(["162111", "3001", "2500"]);
    } finally {
      execFileSync("sqlite3", [index, "update messages set read = 0 where ROWID = 162111;"]);
    }
  });

  test("skips messages that are already known", async () => {
    const mails = await readRecentInboxMail(mailDirectory, new Date((now - 600) * 1000), new Set(["162111", "3001"]));
    expect(mails.map((mail) => mail.id)).toEqual(["2500"]);
  });

  test("uses only the subject when Mail hasn't written the file after 30 seconds", async () => {
    const known = new Set(["162111", "2500", "3001"]);
    const soon = await readRecentInboxMail(mailDirectory, new Date((now - 600) * 1000), known, {
      now: (now + 20) * 1000,
    });
    expect(soon).toEqual([]);

    const later = await readRecentInboxMail(mailDirectory, new Date((now - 600) * 1000), known, {
      now: (now + 40) * 1000,
    });
    expect(later).toEqual([
      expect.objectContaining({ id: "162115", subject: "Not downloaded", html: null, text: null }),
    ]);
  });

  test("uses only the subject when the file can't be parsed", async () => {
    writeFileSync(
      join(mailDirectory, ACCOUNT, "INBOX.mbox", STORE, messagesSubdirectory(162111), "162111.emlx"),
      Buffer.alloc(0)
    );
    const mails = await readRecentInboxMail(mailDirectory, new Date((now - 600) * 1000), new Set(["2500", "3001"]));
    expect(mails[0]).toMatchObject({ id: "162111", subject: "Your sign-in code" });
  });

  test("waits 30 seconds from the first sighting for mail that arrived earlier, such as after sleep", async () => {
    const index = join(mailDirectory, "MailData", "Envelope Index");
    execFileSync("sqlite3", [
      index,
      `insert into messages (ROWID, subject, sender, date_received, mailbox) values (162117, 1, 3, ${now - 120}, 1);`,
    ]);
    const known = new Set(["162111", "2500", "162115", "3001"]);
    const cutoff = new Date((now - 600) * 1000);

    expect(await readRecentInboxMail(mailDirectory, cutoff, known, { now: (now + 100) * 1000 })).toEqual([]);
    expect(await readRecentInboxMail(mailDirectory, cutoff, known, { now: (now + 120) * 1000 })).toEqual([]);
    expect(await readRecentInboxMail(mailDirectory, cutoff, known, { now: (now + 131) * 1000 })).toEqual([
      expect.objectContaining({ id: "162117", sender: "No Address <>", html: null, text: null }),
    ]);
  });

  test("picks up a message once Mail has written its file", async () => {
    writeMessage("INBOX", 162115, "Subject: Not downloaded\n\nYour code is 555555\n");
    const mails = await readRecentInboxMail(
      mailDirectory,
      new Date((now - 600) * 1000),
      new Set(["162111", "2500", "3001"])
    );
    expect(mails.map((mail) => mail.id)).toEqual(["162115"]);
  });
});

describe("isTransientIndexError", () => {
  test("treats a lock or a timeout as passing", () => {
    expect(isTransientIndexError(new Error("Error: in prepare, database is locked (5)"))).toBe(true);
    expect(isTransientIndexError(Object.assign(new Error("Command failed"), { killed: true }))).toBe(true);
  });

  test("treats a missing permission or table as lasting", () => {
    expect(isTransientIndexError(new Error("Error: unable to open database file"))).toBe(false);
    expect(isTransientIndexError(new Error("Error: authorization denied"))).toBe(false);
    expect(isTransientIndexError(new Error("Error: no such column: m.deleted"))).toBe(false);
    expect(isTransientIndexError("not an error")).toBe(false);
  });
});
