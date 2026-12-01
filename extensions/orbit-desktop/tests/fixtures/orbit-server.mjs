import { createInterface } from "node:readline";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const project = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Orbit",
  status: "In Progress",
  description: "A local workspace",
  has_local_copy: true,
  revision: 3,
};
const methods = [];
const tools = [];
const calls = [];
const mode = process.env.FIXTURE_MODE;
const columnId = "44444444-4444-4444-8444-444444444444";
let saved =
  process.env.FIXTURE_DATA && existsSync(process.env.FIXTURE_DATA)
    ? JSON.parse(readFileSync(process.env.FIXTURE_DATA, "utf8"))
    : { revision: 7, scratchpad: "Existing notes\n", tasks: [] };
const image = Buffer.concat([
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7h0AAAAASUVORK5CYII=",
    "base64",
  ),
  Buffer.alloc(70_000, 1),
]);
const projects =
  mode === "mixed-icons"
    ? [
        project,
        {
          ...project,
          id: "22222222-2222-4222-8222-222222222222",
          name: "Uploaded icon",
        },
        {
          ...project,
          id: "33333333-3333-4333-8333-333333333333",
          name: "Initials",
        },
      ]
    : [project];

for await (const line of createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  methods.push(message.method);
  if (message.method === "tools/call") {
    tools.push(message.params.name);
    calls.push(message.params);
  }
  writeFileSync(
    process.env.FIXTURE_STATE,
    JSON.stringify({ pid: process.pid, methods, tools, calls }),
  );
  if (message.id === undefined) continue;

  let result;
  if (message.method === "initialize") {
    if (mode === "hang-initialize") continue;
    result = {
      protocolVersion: message.params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: "Orbit test server", version: "1.0.0" },
    };
  } else if (
    message.method === "tools/call" &&
    message.params.name === "read-workspace-tool"
  ) {
    if (mode === "hang") continue;
    result = {
      content: [
        {
          type: "text",
          text:
            mode === "invalid-json"
              ? "unexpected output"
              : JSON.stringify(
                  mode === "invalid-project"
                    ? [{ ...project, id: "../other" }]
                    : projects,
                ),
        },
      ],
      isError: mode === "tool-error",
    };
  } else if (
    message.method === "tools/call" &&
    message.params.name === "read-project-tool"
  ) {
    const id = message.params.arguments.project_id;
    if (message.params.arguments.section === "inspection") {
      const check = {
        fingerprint: "current",
        checked_at: "2026-12-01T12:00:00Z",
        unavailable: 0,
        skipped: 0,
        packages: [
          {
            name: "example-package",
            ecosystem: "npm",
            current: "1.0.0",
            latest: "2.0.0",
            advisories: [{ id: "fixture-advisory" }],
          },
        ],
      };
      result = {
        content: [
          {
            type: "text",
            text: JSON.stringify([
              {
                availability: "Available",
                package_roots: [
                  {
                    id: columnId,
                    scan_state: "Current",
                    scan_error: null,
                    snapshot: {
                      fingerprint: "current",
                      files: { "package.json": { state: "Current" } },
                    },
                    security: check,
                    outdated: check,
                  },
                ],
              },
            ]),
          },
        ],
      };
      process.stdout.write(
        JSON.stringify({ jsonrpc: "2.0", id: message.id, result }) + "\n",
      );
      continue;
    }
    const icon_type =
      mode === "mixed-icons"
        ? id === project.id
          ? "emoji"
          : id.startsWith("2")
            ? "image"
            : "initials"
        : mode.startsWith("icon-")
          ? "image"
          : "initials";
    result = {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            id,
            name: "Orbit",
            revision: saved.revision,
            scratchpad: saved.scratchpad,
            icon_type,
            icon_emoji: "🪐",
            folders: [
              {
                id: "77777777-7777-4777-8777-777777777777",
                path: process.env.FIXTURE_FOLDER ?? "/tmp",
              },
            ],
            repositories: [
              {
                id: "88888888-8888-4888-8888-888888888888",
                name: "Orbit source",
                remote_url: "git@github.com:captenmasin/orbit.git",
              },
            ],
            links: [
              {
                id: "99999999-9999-4999-8999-999999999999",
                label: "Website",
                url: "https://orbitdesktop.com",
              },
            ],
            documents: [
              {
                id: "66666666-6666-4666-8666-666666666666",
                title: "Setup",
                body: "# Setup\n\nInstall dependencies.",
              },
            ],
            board:
              mode === "no-columns"
                ? []
                : [{ id: columnId, name: "Backlog", tasks: saved.tasks }],
          }),
        },
      ],
    };
  } else if (
    message.method === "tools/call" &&
    message.params.name === "read-asset-tool"
  ) {
    const offset = message.params.arguments.offset;
    const bytes = image.subarray(offset, offset + 65536);
    result = {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            size: mode === "icon-oversize" ? 6 * 1024 * 1024 : image.length,
            mime_type: "image/png",
            offset,
            next_offset:
              mode === "icon-bad-offset"
                ? offset
                : offset + bytes.length < image.length
                  ? offset + bytes.length
                  : null,
            encoding: "base64",
            content: bytes.toString("base64"),
          }),
        },
      ],
      isError: mode === "icon-missing",
    };
  } else if (
    message.method === "tools/call" &&
    message.params.name.startsWith("manage-")
  ) {
    const args = message.params.arguments;
    if (mode === "write-no-ack") process.exit(0);
    const rejected =
      mode === "write-conflict" ||
      args.revision !== saved.revision ||
      (args.action === "scratchpad" && args.baseline !== saved.scratchpad);
    if (!rejected) {
      if (args.action === "scratchpad") saved.scratchpad = args.scratchpad;
      else
        saved.tasks.push({
          id: "55555555-5555-4555-8555-555555555555",
          title: args.title,
          description: args.description,
          tags: [],
        });
      saved.revision++;
      if (process.env.FIXTURE_DATA)
        writeFileSync(process.env.FIXTURE_DATA, JSON.stringify(saved));
    }
    result = {
      content: [
        { type: "text", text: JSON.stringify({ revision: saved.revision }) },
      ],
      isError: rejected,
    };
  } else {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: message.id,
        error: { code: -32601, message: "Unexpected method" },
      }) + "\n",
    );
    continue;
  }

  process.stdout.write(
    JSON.stringify({ jsonrpc: "2.0", id: message.id, result }) + "\n",
  );
}
