import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const mode = process.argv[2];
const args = process.argv.slice(3);
const loginUrl = "https://account.proton.me/desktop/login?app=pass#payload=FAKE_PAYLOAD_TOKEN";

const expectedArgs = {
  "auth-ok": ["info"],
  "auth-denied": ["info"],
  "login-ok": ["login"],
  "login-split-url": ["login"],
  "login-bad-host": ["login"],
  "login-garbage": ["login"],
  "login-hang": ["login"],
  "login-wait": ["login"],
  "login-slow-stop": ["login"],
  "login-url-fail": ["login"],
  "login-finishing": ["login"],
  "login-fail": ["login"],
  "login-fail-unknown": ["login"],
  "malformed-json": ["vault", "list", "--output", "json"],
  "json:vaults-array": ["vault", "list", "--output", "json"],
  "json:vaults-wrapper": ["vault", "list", "--output", "json"],
  "json:vault-shares": ["share", "list", "--only-vaults", "true", "--output", "json"],
  "json:item-shares": ["share", "list", "--only-items", "true", "--output", "json"],
  "json:vault-members": ["vault", "member", "list", "--share-id=vault-1", "--output", "json"],
  "json:items-full": ["item", "list", "--share-id=vault-1", "--output", "json", "--show-secrets"],
  "json:items-2.8.1": ["item", "list", "--share-id=vault-1", "--output", "json", "--show-secrets"],
  "json:folders": ["folder", "list", "--share-id=vault-1", "--output", "json"],
  "json:folders-wrapper": ["folder", "list", "--share-id=vault-1", "--output", "json"],
  "json:item-view": ["item", "view", "--share-id=vault-1", "--item-id=item-login", "--output", "json"],
  "json:item-view-attachments": ["item", "view", "--share-id=vault-1", "--item-id=item-login", "--output", "json"],
  "json:items-attachments": ["item", "list", "--share-id=vault-1", "--output", "json", "--show-secrets"],
  "json:totps-wrapper": ["item", "totp", "--share-id=vault-1", "--item-id=item-1", "--output", "json"],
  "json:totps-flat": ["item", "totp", "--share-id=vault-1", "--item-id=item-1", "--output", "json"],
  unlock: ["session", "unlock"],
  "unlock-echo": ["session", "unlock"],
  "unlock-not-locked": ["session", "unlock"],
  "unlock-no-lock": ["session", "unlock"],
  "unlock-logged-out": ["session", "unlock"],
  "unlock-hang": ["session", "unlock"],
};

// pass-cli 2.7.1's messages: pass/src/macros.rs (assert_response!), pass-cli/src/main.rs and commands/session/unlock.rs.
const LOCKED = "Session is locked. Please unlock your session and try again.";
const LOCKED_ERROR = "Error: Could not perform operation. Reason: SessionLocked";
const INVALIDATED = [
  "Your session has been invalidated and you have been logged out automatically.",
  "Please log in again with: pass login",
];
const LOCK_CODE = "example-123";
const PROMPT_DELAY_MS = 100;

/**
 * Like pass-cli, which reads the code with rpassword: from the terminal only, with echo off unless `echo`. The code
 * must come once the prompt shows: typed before, it would show on screen.
 */
function promptForCode({ echo = false, prompt = "Enter lock code: " } = {}) {
  if (!process.stdin.isTTY) {
    console.error(
      "Error: Error reading lock code\n\nCaused by:\n    0: Error prompting for password\n    1: Device not configured (os error 6)",
    );
    process.exit(1);
  }
  if (!echo) process.stdin.setRawMode(true);
  let prompted = false;
  let typed = "";
  return new Promise((resolve) => {
    process.stdin.on("data", function read(chunk) {
      if (!prompted) {
        console.error("Error: the code came before the prompt");
        process.exit(1);
      }
      typed += chunk.toString("utf8");
      const end = typed.search(/[\r\n]/);
      if (end < 0) return;
      // Like rpassword, which shows the typing again once the code is read.
      process.stdin.off("data", read);
      if (!echo) process.stdin.setRawMode(false);
      process.stdout.write("\r\n");
      resolve(typed.slice(0, end));
    });
    setTimeout(() => {
      prompted = true;
      process.stdout.write(prompt);
    }, PROMPT_DELAY_MS);
  });
}

function wrongCode() {
  console.error("Error: Error unlocking session\n\nCaused by:\n    Could not perform operation. Reason: InvalidValue");
  process.exit(1);
}

if (mode in expectedArgs && JSON.stringify(args) !== JSON.stringify(expectedArgs[mode])) {
  console.error(`Unexpected arguments for ${mode}`);
  process.exit(3);
}

// Schema-derived subsets of pass-cli 2.5.1 JSON output (tag 2.5.1, commit 5d0cfbf):
// https://github.com/protonpass/pass-cli/tree/5d0cfbf8b7875550ce2494dd322032c34a3a6a72/pass-cli/src/commands
const fixtures = {
  "vaults-array": [{ share_id: "vault-1", name: "Personal", item_count: 3, role: "Owner" }],
  "vaults-wrapper": {
    vaults: [{ name: "Work", vault_id: "vault-id-2", share_id: "vault-2" }],
  },
  "vault-shares": {
    shares: [
      { id: "vault-1", name: "Personal", share_type: "Vault", share_role: "Owner" },
      { id: "vault-2", name: "Work", share_type: "Vault", share_role: "Viewer" },
      {
        id: "vault-3",
        name: "Shared Projects",
        share_type: "Vault",
        share_role: { Custom: { name: "4", permission: 2 } },
      },
    ],
  },
  "item-shares": {
    shares: [
      { id: "item-share-1", name: "Streaming", share_type: "Item", share_role: "Viewer" },
      { id: "item-share-2", name: "Door Code", share_type: "Item", share_role: "Editor" },
    ],
  },
  "vault-members": [
    {
      member_share_id: "member-1",
      email: "alice@example.com",
      name: "Alice",
      is_group_share: false,
      role: "Owner",
      target_type: "Vault",
    },
    {
      member_share_id: "member-2",
      email: "bob@example.com",
      name: "Bob",
      is_group_share: false,
      role: "Viewer",
      target_type: "Vault",
    },
  ],
  "items-full": {
    items: [
      {
        id: "item-login",
        state: "Active",
        create_time: "2025-01-15T08:00:00",
        modify_time: "2025-06-01T12:34:56",
        folder_id: "folder-cards",
        content: {
          title: "Example Login",
          content: {
            Login: {
              username: "alice",
              email: "alice@example.com",
              password: "must-never-be-cached",
              urls: [{ url: "https://example.com/login" }],
              totp_uri: "otpauth://totp/Example?secret=MUST_NEVER_BE_CACHED",
            },
          },
        },
      },
      {
        id: "item-trashed",
        state: "Trashed",
        content: { title: "Deleted", content: { Note: {} } },
      },
    ],
  },
  // pass-cli 2.8.1's `item list --show-secrets`: each item has its last use by Proton Pass (2.7.1, null when never
  // used) and whether it's pinned (2.8.1); the vault's folders come with the items (2.6.0, commands/item/list.rs).
  "items-2.8.1": {
    items: [
      {
        id: "item-login",
        share_id: "vault-1",
        vault_id: "vault-id-1",
        state: "Active",
        flags: [],
        create_time: "2025-01-15T08:00:00",
        modify_time: "2025-06-01T12:34:56",
        last_use_time: "2026-11-30T18:45:00",
        folder_id: "folder-cards",
        pinned: true,
        content: {
          title: "Example Login",
          content: { Login: { username: "alice", password: "must-never-be-cached", urls: [] } },
        },
      },
      {
        id: "item-note",
        share_id: "vault-1",
        vault_id: "vault-id-1",
        state: "Active",
        flags: [],
        create_time: "2025-01-15T08:00:00",
        modify_time: "2025-01-15T08:00:00",
        last_use_time: null,
        folder_id: null,
        pinned: false,
        content: { title: "Example Note", content: { Note: {} } },
      },
    ],
    folders: [
      { folder_id: "folder-banking", folder_name: "Banking", parent_id: null },
      { folder_id: "folder-cards", folder_name: "Cards", parent_id: "folder-banking" },
    ],
  },
  // pass/src/domain/models/folder.rs: content is FolderData, whose only field is the name.
  folders: [
    { id: "folder-banking", share_id: "vault-1", parent_folder_id: null, content: { name: "Banking" } },
    { id: "folder-cards", share_id: "vault-1", parent_folder_id: "folder-banking", content: { name: "Cards" } },
  ],
  "folders-wrapper": { folders: [{ folder_id: "folder-banking", folder_name: "Banking", parent_id: null }] },
  "item-view": {
    item: {
      id: "item-login",
      content: {
        title: "Example Login",
        content: {
          Login: {
            username: "alice",
            password: "detail-password",
            urls: [{ url: "https://example.com/login" }],
          },
        },
      },
    },
    attachments: [],
  },
  // pass/src/item/get_one.rs: `item view` prints the item and, beside it, its attachments (proton-pass-common's
  // ItemAttachment), with what decrypts them, which the extension has no use for.
  "item-view-attachments": {
    item: {
      id: "item-login",
      flags: ["ItemHasFiles"],
      content: {
        title: "Example Login",
        content: {
          Login: {
            username: "alice",
            password: "detail-password",
            urls: [{ url: "https://example.com/login" }],
          },
        },
      },
    },
    attachments: [
      {
        id: "attachment-1",
        size: 1258291,
        encryption_version: 1,
        content: { name: "passport.pdf", mime_type: "application/pdf" },
        chunks: [{ chunk_id: "chunk-1", index: 0, size: 1258291 }],
        encrypted_file_key: [1, 2, 3],
      },
      {
        id: "attachment-2",
        size: 86016,
        encryption_version: 1,
        content: { name: "contract.pdf", mime_type: "application/pdf" },
        chunks: [{ chunk_id: "chunk-2", index: 0, size: 86016 }],
        encrypted_file_key: [4, 5, 6],
      },
    ],
  },
  // pass/src/domain/models/item/mod.rs: an item's `flags`, ItemHasFiles for one that has attachments and
  // ItemHasHadFiles for one that had some.
  "items-attachments": {
    items: [
      {
        id: "item-passport",
        state: "Active",
        flags: ["SkipHealthCheck", "ItemHasFiles"],
        content: { title: "Passport", content: { Note: {} } },
      },
      {
        id: "item-login",
        state: "Active",
        flags: ["ItemHasHadFiles"],
        content: { title: "Example Login", content: { Login: { username: "alice" } } },
      },
    ],
  },
  // `item list` without `--show-secrets` (pass-cli 2.7.1's ItemSummary): no contents, only the type.
  "items-summary": {
    items: [
      {
        id: "item-login",
        share_id: "vault-9",
        vault_id: "vault-id-9",
        state: "Active",
        flags: [],
        create_time: "2026-01-15T08:00:00",
        modify_time: "2026-06-01T12:34:56",
        last_use_time: null,
        folder_id: "folder-team",
        title: "Team Login",
        item_type: "login",
      },
      {
        id: "item-card",
        share_id: "vault-9",
        vault_id: "vault-id-9",
        state: "Active",
        flags: [],
        create_time: "2026-01-15T08:00:00",
        modify_time: "2026-01-15T08:00:00",
        last_use_time: "2026-02-03T04:05:06",
        title: "Company Card",
        item_type: "credit_card",
      },
      {
        id: "item-old",
        share_id: "vault-9",
        vault_id: "vault-id-9",
        state: "Trashed",
        flags: [],
        create_time: "2026-01-15T08:00:00",
        modify_time: "2026-01-15T08:00:00",
        last_use_time: null,
        title: "Old Note",
        item_type: "note",
      },
    ],
    folders: [{ folder_id: "folder-team", folder_name: "Team", parent_id: null }],
  },
  "totps-wrapper": { totps: { totp: "123456", recovery: "654321" } },
  "totps-flat": { primary: "111222", secondary: "333444" },
};

if ((mode?.startsWith("unlock") || mode?.startsWith("session:")) && process.env.FAKE_PASS_CLI_LOG) {
  appendFileSync(process.env.FAKE_PASS_CLI_LOG, `${JSON.stringify({ args, env: process.env })}\n`);
}

/**
 * `info --output json`, then `session unlock` run without a terminal, for a session that has a lock code or not:
 * locked, unlocked, without one (`no-lock`), or whose lock code was removed between the two (`lock-removed`). Or
 * logged out (`logged-out`).
 */
async function sessionState(state) {
  const command = args.join(" ");
  if (state === "logged-out") {
    console.error("Error: This operation requires an authenticated client");
    process.exitCode = 1;
  } else if (command === "info --output json") {
    // pass-cli 2.7.1's InfoOutput, commands/info.rs.
    const info = { release_track: "stable", id: "user-1", username: "alice", email: "alice@example.com" };
    console.log(JSON.stringify({ ...info, session_has_lock: state !== "no-lock", session_lock_after_seconds: 300 }));
  } else if (command !== "session unlock") {
    console.error(`Unexpected arguments for ${mode}`);
    process.exit(3);
  } else if (state === "unlocked") {
    console.log("Session is not locked");
  } else if (state === "locked") {
    // Without a terminal, the prompt fails, before any code is checked.
    if (await promptForCode()) wrongCode();
  } else {
    console.error("Error: Session has no lock");
    process.exitCode = 1;
  }
}

function failLock(error, ...causes) {
  console.error([`Error: ${error}`, ...(causes.length ? ["", "Caused by:", ...causes] : [])].join("\n"));
  process.exit(1);
}

/**
 * The session lock's commands, as pass-cli 2.7.1's commands/session/*.rs, on the session kept in the JSON file that
 * FAKE_PASS_CLI_STATE names: its lock's `code` and `seconds`, if it has one, and whether it's `locked`. What goes wrong
 * on purpose: `removeFails` and `createFails`, "refused" (nothing done), "answer-lost" (done, but pass-cli fails
 * anyway) or "hang" (done, but pass-cli never ends), and `checkFails`, for the lock check.
 */
async function sessionLock() {
  const state = JSON.parse(readFileSync(process.env.FAKE_PASS_CLI_STATE, "utf8"));
  const save = (changes) => writeFileSync(process.env.FAKE_PASS_CLI_STATE, JSON.stringify({ ...state, ...changes }));
  const offline = ["    0: Error sending request", "    1: network is unreachable"];
  const wrong = "    Could not perform operation. Reason: InvalidValue";
  const hang = () => new Promise(() => setInterval(() => {}, 1_000));
  const [group, command, ...options] = args;
  if (process.env.FAKE_PASS_CLI_LOG)
    appendFileSync(process.env.FAKE_PASS_CLI_LOG, `${JSON.stringify({ args, env: process.env })}\n`);
  if (state.ended) {
    for (const line of INVALIDATED) console.error(line);
    process.exit(1);
  }
  if (args.join(" ") === "info --output json") {
    const lock = { session_has_lock: state.code !== undefined, session_lock_after_seconds: state.seconds ?? null };
    console.log(JSON.stringify({ release_track: "stable", id: "user-1", ...lock }));
  } else if (group === "session" && command === "unlock" && !options.length) {
    if (state.checkFails && !process.stdin.isTTY) failLock("Error checking session lock", ...offline);
    if (state.code === undefined) failLock("Session has no lock");
    if (!state.locked) return console.log("Session is not locked");
    if ((await promptForCode()) !== state.code) failLock("Error unlocking session", wrong);
    save({ locked: false });
    console.log("Session unlocked successfully");
  } else if (group === "session" && command === "remove-lock" && !options.length) {
    if (state.code === undefined) failLock("Session has no lock");
    const code = await promptForCode();
    if (state.removeFails === "refused") failLock("Error removing session lock", ...offline);
    if (code !== state.code) failLock("Error removing session lock", wrong);
    save({ code: undefined, seconds: undefined });
    if (state.removeFails === "answer-lost") failLock("Error persisting session");
    if (state.removeFails === "hang") await hang();
    console.log("Session lock removed successfully");
  } else if (group === "session" && command === "create-lock") {
    if (state.code !== undefined) failLock("Session already has a lock");
    const code = await promptForCode();
    if ((await promptForCode({ prompt: "Re-enter lock code: " })) !== code) failLock("Lock codes do not match");
    const seconds = options[0] === "--idle-timeout" && options.length === 2 ? Number(options[1]) : NaN;
    if (!(seconds >= 30)) failLock("Lock time must be at least 30 seconds");
    if (seconds > 900) failLock("Lock time must be at most 900 seconds");
    if (state.createFails === "refused") failLock("Error locking session", ...offline);
    save({ code, seconds });
    if (state.createFails === "answer-lost") failLock("Error persisting session");
    if (state.createFails === "hang") await hang();
    console.log("Session locked successfully");
  } else {
    console.error(`Unexpected arguments for ${mode}`);
    process.exit(3);
  }
  process.exit(0);
}

switch (mode) {
  case "session-lock":
    await sessionLock();
    break;
  case "session:locked":
  case "session:unlocked":
  case "session:no-lock":
  case "session:lock-removed":
  case "session:logged-out":
    await sessionState(mode.slice("session:".length));
    break;
  // Any command, once the session has locked itself after a while unused.
  case "locked":
    console.error(LOCKED);
    console.error(LOCKED_ERROR);
    process.exitCode = 1;
    break;
  // Any command, once Proton has ended the session, e.g. after too many wrong lock codes.
  case "session-invalidated":
    for (const line of INVALIDATED) console.error(line);
    process.exitCode = 1;
    break;
  case "unlock": {
    const code = await promptForCode();
    if (code !== LOCK_CODE) wrongCode();
    console.log("Session unlocked successfully");
    process.exit(0);
    break;
  }
  // A terminal that shows what's typed: the code must not show up in the extension anyway.
  case "unlock-echo":
    await promptForCode({ echo: true });
    wrongCode();
    break;
  case "unlock-not-locked":
    console.log("Session is not locked");
    break;
  case "unlock-no-lock":
    console.error("Error: Session has no lock");
    process.exitCode = 1;
    break;
  case "unlock-logged-out":
    for (const line of INVALIDATED) console.error(line);
    process.exitCode = 1;
    break;
  case "unlock-hang":
    process.on("SIGHUP", () => process.exit(1));
    setInterval(() => {}, 1_000);
    break;
  // A vault shared with a flag that hides its items' contents: pass-cli 2.7.1 refuses them ("not allowed by policy"),
  // and still lists the items' names. FAKE_PASS_CLI_LOG, when set, gets each command's arguments.
  case "policy-hidden":
    if (process.env.FAKE_PASS_CLI_LOG) appendFileSync(process.env.FAKE_PASS_CLI_LOG, `${args.join(" ")}\n`);
    if (args[1] === "view" || args.includes("--show-secrets")) {
      console.error("Error: Viewing the contents of this item is not allowed by policy");
      process.exitCode = 1;
    } else {
      console.log(JSON.stringify(fixtures["items-summary"]));
    }
    break;
  case "echo-args":
    console.log(JSON.stringify(args));
    break;
  // `item attachment download` (pass-cli/src/commands/item/attachment/download.rs) creates the file at --output, or
  // empties the one that's there, then fills it: a download that fails leaves a file behind.
  case "attachment-download":
  case "attachment-download-slow":
  case "attachment-download-fail": {
    const ids = ["--share-id=vault-1", "--item-id=item-login", "--attachment-id=attachment-1"];
    const output = args[6]?.startsWith("--output=") ? args[6].slice("--output=".length) : "";
    if (JSON.stringify(args.slice(0, 6)) !== JSON.stringify(["item", "attachment", "download", ...ids]) || !output) {
      console.error(`Unexpected arguments for ${mode}`);
      process.exit(3);
    }
    console.log("Downloading attachment...");
    if (mode === "attachment-download-fail") {
      writeFileSync(output, "PARTIAL");
      // A made-up message: what matters here is the file left behind.
      console.error("Error: The attachment couldn't be downloaded");
      process.exitCode = 1;
      break;
    }
    if (mode === "attachment-download-slow") await new Promise((resolve) => setTimeout(resolve, 400));
    writeFileSync(output, "FAKE ATTACHMENT");
    console.log(`Successfully downloaded attachment to: ${output}`);
    break;
  }
  case "auth-ok":
    break;
  case "auth-denied":
    console.error("Error: This operation requires an authenticated client");
    process.exitCode = 1;
    break;
  case "login-ok":
    console.log(
      `\nPlease open the following URL in your browser to complete authentication:\n\n${loginUrl}\n\nWaiting for authentication to complete...`,
    );
    break;
  case "login-split-url": {
    const splitAt = loginUrl.indexOf("#payload=") + 5;
    process.stdout.write(`Please open the following URL:\n${loginUrl.slice(0, splitAt)}`);
    setTimeout(() => {
      process.stdout.write(`${loginUrl.slice(splitAt)}\nWaiting for authentication to complete...\n`);
    }, 50);
    break;
  }
  case "login-bad-host":
    console.log("https://evil.com/desktop/login?app=pass#payload=BAD_HOST_TOKEN");
    break;
  case "login-garbage":
    console.log("Pass CLI changed this message and printed no browser URL.");
    break;
  case "login-hang":
    process.on("SIGTERM", () => process.exit(0));
    setInterval(() => {}, 1_000);
    break;
  case "login-wait":
    console.log(
      `Please open the following URL in your browser:\n${loginUrl}\nWaiting for authentication to complete...`,
    );
    process.on("SIGTERM", () => process.exit(0));
    setInterval(() => {}, 1_000);
    break;
  case "login-slow-stop":
    console.log(`Please open the following URL in your browser:\n${loginUrl}\n`);
    process.on("SIGTERM", () => setTimeout(() => process.exit(1), 500));
    setInterval(() => {}, 1_000);
    break;
  case "login-finishing":
    console.log(
      `Please open the following URL in your browser:\n${loginUrl}\nWaiting for authentication to complete...`,
    );
    setTimeout(() => console.log("Web authentication complete, setting up your account"), 50);
    process.on("SIGTERM", () => process.exit(0));
    setInterval(() => {}, 1_000);
    break;
  // pass-cli 2.7.1 says it differently once the browser login is done.
  case "login-finishing-2.7.1":
    console.log(
      `Please open the following URL in your browser:\n${loginUrl}\nWaiting for authentication to complete...`,
    );
    setTimeout(() => console.log("Web authentication succeeded. Pulling your data, this may take a moment..."), 50);
    process.on("SIGTERM", () => process.exit(0));
    setInterval(() => {}, 1_000);
    break;
  case "login-finishing-2.7.1-fail":
    console.log(
      `Please open the following URL in your browser:\n${loginUrl}\nWaiting for authentication to complete...`,
    );
    console.log("Web authentication succeeded. Pulling your data, this may take a moment...");
    setTimeout(() => {
      console.error("Error: Something unexpected");
      process.exitCode = 1;
    }, 50);
    break;
  case "login-url-fail":
    console.log(
      `Please open the following URL in your browser:\n${loginUrl}\nWaiting for authentication to complete...`,
    );
    setTimeout(() => {
      console.error("Error: This operation requires an authenticated client");
      process.exitCode = 1;
    }, 50);
    break;
  case "login-fail":
    console.error("Error: This operation requires an authenticated client");
    console.error("payload=FAIL_PAYLOAD_TOKEN");
    process.exitCode = 1;
    break;
  case "login-fail-unknown":
    console.error("unexpected payload=UNKNOWN_PAYLOAD_TOKEN");
    process.exitCode = 2;
    break;
  case "malformed-json":
    console.log("{not json");
    break;
  case "version-silent":
    break;
  case "version-hang":
    setInterval(() => {}, 1_000);
    break;
  default:
    // As pass-cli 2.5.1 prints `pass-cli --version`, with the version after the colon.
    if (mode?.startsWith("version:")) {
      if (JSON.stringify(args) === JSON.stringify(["--version"])) {
        console.log(`pass-cli ${mode.slice(8)} (0123abc)`);
      } else {
        console.error(`Unexpected arguments for ${mode}`);
        process.exitCode = 3;
      }
    } else if (mode?.startsWith("json:")) {
      const fixture = fixtures[mode.slice(5)];
      if (fixture === undefined) {
        console.error(`Unknown fixture: ${mode.slice(5)}`);
        process.exitCode = 2;
      } else {
        console.log(JSON.stringify(fixture));
      }
    } else {
      console.error(`Unknown mode: ${mode ?? "<missing>"}`);
      process.exitCode = 2;
    }
}
