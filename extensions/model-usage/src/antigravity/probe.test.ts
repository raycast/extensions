import assert from "node:assert/strict";
import test from "node:test";

test("parseProcessInfoFromPsOutput extracts pid, csrf token and extension port", async () => {
  const { parseProcessInfoFromPsOutput } = await import("./probe.ts");

  const output = `
  111 /Applications/Other.app/Contents/MacOS/language_server_macos --app_data_dir other --csrf_token abc
  222 /Applications/Antigravity.app/Contents/MacOS/language_server_macos --app_data_dir antigravity --csrf_token token-123 --extension_server_port 48765
  `;

  const parsed = parseProcessInfoFromPsOutput(output);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 222);
  assert.equal(parsed.processInfo?.csrfToken, "token-123");
  assert.equal(parsed.processInfo?.extensionPort, 48765);
});

test("parseProcessInfoFromPsOutput detects the suffix-less language_server binary (Antigravity 2.7+)", async () => {
  const { parseProcessInfoFromPsOutput } = await import("./probe.ts");

  const output = `
  14265 /Applications/Antigravity.app/Contents/Resources/bin/language_server --standalone --override_ide_name antigravity --https_server_port 0 --csrf_token d49cf160-19c7-4601-97f3-56694388220f --app_data_dir antigravity
  `;

  const parsed = parseProcessInfoFromPsOutput(output);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 14265);
  assert.equal(parsed.processInfo?.csrfToken, "d49cf160-19c7-4601-97f3-56694388220f");
  assert.equal(parsed.processInfo?.extensionPort, null);
});

test("parseProcessInfoFromPsOutput ignores a Windsurf language server that is not Antigravity", async () => {
  const { parseProcessInfoFromPsOutput } = await import("./probe.ts");

  const output = `
  41540 /Applications/Devin.app/Contents/Resources/app/extensions/windsurf/bin/language_server_macos_arm --ide_name windsurf --extension_server_port 57388
  `;

  const parsed = parseProcessInfoFromPsOutput(output);

  assert.equal(parsed.sawAntigravityProcess, false);
  assert.equal(parsed.processInfo, null);
});

test("parseProcessInfoFromPsOutput prefers the Antigravity app over agy fallback", async () => {
  const { parseProcessInfoFromPsOutput } = await import("./probe.ts");

  const output = `
  111 /Users/user/.local/bin/agy --dangerously-skip-permissions
  222 /Applications/Antigravity.app/Contents/MacOS/language_server_macos --app_data_dir antigravity --csrf_token token-123 --extension_server_port 48765
  `;

  const parsed = parseProcessInfoFromPsOutput(output);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 222);
  assert.equal(parsed.processInfo?.csrfToken, "token-123");
  assert.equal(parsed.processInfo?.extensionPort, 48765);
});

test("parseProcessInfoFromPsOutput marks antigravity seen when csrf token missing", async () => {
  const { parseProcessInfoFromPsOutput } = await import("./probe.ts");

  const output = `
  333 /Applications/Antigravity.app/Contents/MacOS/language_server_macos --app_data_dir antigravity --extension_server_port 41234
  `;

  const parsed = parseProcessInfoFromPsOutput(output);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.equal(parsed.processInfo, null);
});

test("parseProcessInfoFromWindowsProcessList extracts pid, csrf token and extension port for x64", async () => {
  const { parseProcessInfoFromWindowsProcessList } = await import("./probe.ts");

  const parsed = parseProcessInfoFromWindowsProcessList([
    {
      ProcessId: 444,
      Name: "language_server_windows_x64.exe",
      ExecutablePath:
        "C:\\Users\\me\\AppData\\Local\\Programs\\Antigravity\\resources\\app\\extensions\\antigravity\\bin\\language_server_windows_x64.exe",
      CommandLine:
        '"C:\\Users\\me\\AppData\\Local\\Programs\\Antigravity\\resources\\app\\extensions\\antigravity\\bin\\language_server_windows_x64.exe" --app_data_dir C:\\Users\\me\\AppData\\Roaming\\Antigravity --csrf_token token-456 --extension_server_port 51234',
    },
  ]);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 444);
  assert.equal(parsed.processInfo?.csrfToken, "token-456");
  assert.equal(parsed.processInfo?.extensionPort, 51234);
});

test("parseProcessInfoFromWindowsProcessList detects the suffix-less language_server.exe binary", async () => {
  const { parseProcessInfoFromWindowsProcessList } = await import("./probe.ts");

  const parsed = parseProcessInfoFromWindowsProcessList([
    {
      ProcessId: 445,
      Name: "language_server.exe",
      ExecutablePath:
        "C:\\Users\\me\\AppData\\Local\\Programs\\Antigravity\\resources\\app\\extensions\\antigravity\\bin\\language_server.exe",
      CommandLine:
        '"C:\\Users\\me\\AppData\\Local\\Programs\\Antigravity\\resources\\app\\extensions\\antigravity\\bin\\language_server.exe" --app_data_dir C:\\Users\\me\\AppData\\Roaming\\Antigravity --csrf_token token-789 --extension_server_port 51235',
    },
  ]);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 445);
  assert.equal(parsed.processInfo?.csrfToken, "token-789");
  assert.equal(parsed.processInfo?.extensionPort, 51235);
});

test("parseProcessInfoFromWindowsProcessList prefers the Antigravity app over agy fallback", async () => {
  const { parseProcessInfoFromWindowsProcessList } = await import("./probe.ts");

  const parsed = parseProcessInfoFromWindowsProcessList([
    {
      ProcessId: 333,
      Name: "agy",
      ExecutablePath: "C:\\Users\\me\\.local\\bin\\agy",
      CommandLine: "agy --dangerously-skip-permissions",
    },
    {
      ProcessId: 444,
      Name: "language_server_windows_x64.exe",
      ExecutablePath:
        "C:\\Users\\me\\AppData\\Local\\Programs\\Antigravity\\resources\\app\\extensions\\antigravity\\bin\\language_server_windows_x64.exe",
      CommandLine:
        '"C:\\Users\\me\\AppData\\Local\\Programs\\Antigravity\\resources\\app\\extensions\\antigravity\\bin\\language_server_windows_x64.exe" --app_data_dir C:\\Users\\me\\AppData\\Roaming\\Antigravity --csrf_token token-456 --extension_server_port 51234',
    },
  ]);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 444);
  assert.equal(parsed.processInfo?.csrfToken, "token-456");
  assert.equal(parsed.processInfo?.extensionPort, 51234);
});

test("parseProcessInfoFromWindowsProcessList detects the agy.exe CLI fallback", async () => {
  const { parseProcessInfoFromWindowsProcessList } = await import("./probe.ts");

  const parsed = parseProcessInfoFromWindowsProcessList([
    {
      ProcessId: 777,
      Name: "agy.exe",
      ExecutablePath: "C:\\Users\\me\\.local\\bin\\agy.exe",
      CommandLine: '"C:\\Users\\me\\.local\\bin\\agy.exe" --dangerously-skip-permissions',
    },
  ]);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 777);
  assert.equal(parsed.processInfo?.csrfToken, "cli-dummy-token");
});

test("parseProcessInfoFromWindowsProcessList detects agy.exe installed under a path with spaces", async () => {
  const { parseProcessInfoFromWindowsProcessList } = await import("./probe.ts");

  const parsed = parseProcessInfoFromWindowsProcessList([
    {
      ProcessId: 888,
      Name: "agy.exe",
      ExecutablePath: "C:\\Program Files\\AGY\\agy.exe",
      CommandLine: '"C:\\Program Files\\AGY\\agy.exe" --dangerously-skip-permissions',
    },
  ]);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 888);
  assert.equal(parsed.processInfo?.csrfToken, "cli-dummy-token");
});

test("parseProcessInfoFromWindowsProcessList marks antigravity arm64 process seen when csrf token missing", async () => {
  const { parseProcessInfoFromWindowsProcessList } = await import("./probe.ts");

  const parsed = parseProcessInfoFromWindowsProcessList([
    {
      ProcessId: 555,
      Name: "language_server_windows_arm.exe",
      ExecutablePath:
        "C:\\Users\\me\\AppData\\Local\\Programs\\Antigravity\\resources\\app\\extensions\\antigravity\\bin\\language_server_windows_arm.exe",
    },
  ]);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.equal(parsed.processInfo, null);
});

test("parseListeningPorts parses and de-duplicates listening ports", async () => {
  const { parseListeningPorts } = await import("./probe.ts");

  const output = `
COMMAND   PID USER   FD   TYPE             DEVICE SIZE/OFF NODE NAME
server    222 me    10u  IPv4 0x0000000000000000      0t0  TCP 127.0.0.1:8080 (LISTEN)
server    222 me    11u  IPv4 0x0000000000000000      0t0  TCP *:8080 (LISTEN)
server    222 me    12u  IPv4 0x0000000000000000      0t0  TCP 127.0.0.1:9090 (LISTEN)
`;

  const ports = parseListeningPorts(output);

  assert.deepEqual(ports, [8080, 9090]);
});

test("parseListeningPortsFromNetstatOutput parses and de-duplicates Windows listening ports for one pid", async () => {
  const { parseListeningPortsFromNetstatOutput } = await import("./probe.ts");

  const output = `
  Proto  Local Address          Foreign Address        State           PID
  TCP    127.0.0.1:6463         0.0.0.0:0              LISTENING       19692
  TCP    127.0.0.1:6463         0.0.0.0:0              LISTENING       19692
  TCP    [::1]:7768             [::]:0                 LISTENING       19692
  TCP    127.0.0.1:51234        0.0.0.0:0              LISTENING       99999
`;

  const ports = parseListeningPortsFromNetstatOutput(output, 19692);

  assert.deepEqual(ports, [6463, 7768]);
});

test("requestWithFallback retries with HTTP on the same port when HTTPS fails", async () => {
  const { requestWithFallback } = await import("./probe.ts");

  const attempts: string[] = [];

  const sendRequest = async (options: { scheme: "http" | "https"; port: number }) => {
    attempts.push(`${options.scheme}:${options.port}`);

    if (options.scheme === "https") {
      throw new Error("tls failed");
    }

    return { ok: true };
  };

  const result = await requestWithFallback(
    { path: "/test", body: {} },
    { httpsPort: 8443, httpPort: 8443, csrfToken: "csrf", timeoutMs: 1000 },
    sendRequest as never,
  );

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(attempts, ["https:8443", "http:8443"]);
});

test("requestWithFallback retries HTTP on detected port when extension HTTP port is unavailable", async () => {
  const { requestWithFallback } = await import("./probe.ts");

  const attempts: string[] = [];

  const sendRequest = async (options: { scheme: "http" | "https"; port: number }) => {
    attempts.push(`${options.scheme}:${options.port}`);

    if (options.scheme === "https") {
      throw new Error("tls failed");
    }

    return { ok: true };
  };

  const result = await requestWithFallback(
    { path: "/test", body: {} },
    { httpsPort: 9443, httpPort: null, csrfToken: "csrf", timeoutMs: 1000 },
    sendRequest as never,
  );

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(attempts, ["https:9443", "http:9443"]);
});

test("parseProcessInfoFromPsOutput extracts pid and csrf token for antigravity-cli path", async () => {
  const { parseProcessInfoFromPsOutput } = await import("./probe.ts");

  const output = `
  333 /Users/user/.gemini/antigravity-cli/bin/language_server_macos --csrf_token token-cli --extension_server_port 51234
  `;

  const parsed = parseProcessInfoFromPsOutput(output);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 333);
  assert.equal(parsed.processInfo?.csrfToken, "token-cli");
  assert.equal(parsed.processInfo?.extensionPort, 51234);
});

test("parseProcessInfoFromPsOutput extracts pid and dummy csrf token for agy process", async () => {
  const { parseProcessInfoFromPsOutput } = await import("./probe.ts");

  const output = `
  444 /Users/user/.local/bin/agy --dangerously-skip-permissions
  `;

  const parsed = parseProcessInfoFromPsOutput(output);

  assert.equal(parsed.sawAntigravityProcess, true);
  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 444);
  assert.equal(parsed.processInfo?.csrfToken, "cli-dummy-token");
});

test("parseProcessInfoFromPsOutput ignores helpers with antigravity-cli only in their arguments", async () => {
  const { parseProcessInfoFromPsOutput } = await import("./probe.ts");

  // A git subprocess the agy CLI spawns inside its scratch dir: it references an
  // antigravity-cli path in its arguments but its executable is `git` and it holds
  // no listening socket. It must not be picked over the real agy process.
  const output = `
  53536 /Library/Developer/CommandLineTools/usr/libexec/git-core/git --shallow-file /Users/user/.gemini/antigravity-cli/scratch/repo/.git/shallow.lock index-pack --stdin --fix-thin
  14229 agy --dangerously-skip-permissions
  `;

  const parsed = parseProcessInfoFromPsOutput(output);

  assert.ok(parsed.processInfo);
  assert.equal(parsed.processInfo?.pid, 14229);
  assert.equal(parsed.processInfo?.csrfToken, "cli-dummy-token");
});

const USER_STATUS_RESPONSE = {
  userStatus: {
    email: "user@example.com",
    planStatus: { planInfo: { planName: "Pro" } },
    cascadeModelConfigData: { clientModelConfigs: [] },
  },
};

const QUOTA_SUMMARY_RESPONSE = {
  response: {
    groups: [
      {
        displayName: "Gemini Models",
        buckets: [
          {
            bucketId: "gemini-5h",
            displayName: "5-Hour Limit",
            window: "5h",
            remainingFraction: 0.4,
            resetTime: "2099-12-24T12:00:00Z",
          },
          {
            bucketId: "gemini-weekly",
            displayName: "Weekly Limit",
            window: "weekly",
            remainingFraction: 0.74,
            resetTime: "2099-12-28T12:00:00Z",
          },
        ],
      },
    ],
  },
};

// A plain HTTP server that answers like the language server's Connect API: 200 with the given JSON for the
// methods it serves, 404 for the rest.
async function startLanguageServerStub(
  responses: Record<string, unknown>,
): Promise<{ port: number; close: () => Promise<void> }> {
  const http = await import("node:http");

  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      const method = req.url?.split("/").pop() ?? "";
      if (req.headers["x-codeium-csrf-token"] === "test-csrf" && method in responses) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(responses[method]));
        return;
      }
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end('{"code":"unimplemented"}');
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");

  return {
    port: address.port,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

// A listener that accepts connections and never answers, counting each connection attempt.
async function startSilentListener(): Promise<{ port: number; connections: () => number; close: () => Promise<void> }> {
  const net = await import("node:net");
  const sockets = new Set<import("node:net").Socket>();
  let connections = 0;

  const server = net.createServer((socket) => {
    connections += 1;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");

  return {
    port: address.port,
    connections: () => connections,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

test("findWorkingPort finds the Antigravity 2.37 port, which serves GetUserStatus but not GetUnleashData, and its quotas", async () => {
  const { findWorkingPort, requestWithFallback } = await import("./probe.ts");
  const { parseAntigravityUserStatusResponse } = await import("./parser.ts");
  const otherPort = await startLanguageServerStub({});
  const apiPort = await startLanguageServerStub({
    GetUserStatus: USER_STATUS_RESPONSE,
    RetrieveUserQuotaSummary: QUOTA_SUMMARY_RESPONSE,
  });

  try {
    const port = await findWorkingPort([otherPort.port, apiPort.port], "test-csrf", 2000);
    assert.equal(port, apiPort.port);

    // The selected port supplies what the quota fetch reads next.
    const context = { httpsPort: port, httpPort: port, csrfToken: "test-csrf", timeoutMs: 2000 };
    const body = { metadata: {} };
    const status = await requestWithFallback(
      { path: "/exa.language_server_pb.LanguageServerService/GetUserStatus", body },
      context,
    );
    const summary = await requestWithFallback(
      { path: "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary", body },
      context,
    );
    const parsed = parseAntigravityUserStatusResponse(status, summary);

    assert.equal(parsed.error, null);
    const buckets = parsed.usage?.quotaGroups?.[0].buckets ?? [];
    assert.deepEqual(
      buckets.map((bucket) => [bucket.window, bucket.percentLeft]),
      [
        ["5h", 40],
        ["weekly", 74],
      ],
    );
  } finally {
    await otherPort.close();
    await apiPort.close();
  }
});

test("findWorkingPort prefers a later GetUnleashData port over an earlier port that answers GetUserStatus", async () => {
  const { findWorkingPort } = await import("./probe.ts");
  const statusPort = await startLanguageServerStub({ GetUserStatus: USER_STATUS_RESPONSE });
  const legacyPort = await startLanguageServerStub({ GetUnleashData: {} });

  try {
    assert.equal(await findWorkingPort([statusPort.port, legacyPort.port], "test-csrf", 2000), legacyPort.port);
  } finally {
    await statusPort.close();
    await legacyPort.close();
  }
});

for (const [name, reply] of [
  ["no userStatus", {}],
  ["an array userStatus", { userStatus: [] }],
  ["an API error code", { code: 7, userStatus: USER_STATUS_RESPONSE.userStatus }],
] as const) {
  test(`findWorkingPort skips a port whose GetUserStatus reply has ${name}`, async () => {
    const { findWorkingPort } = await import("./probe.ts");
    const unusablePort = await startLanguageServerStub({ GetUserStatus: reply });
    const apiPort = await startLanguageServerStub({ GetUserStatus: USER_STATUS_RESPONSE });

    try {
      assert.equal(await findWorkingPort([unusablePort.port, apiPort.port], "test-csrf", 2000), apiPort.port);
    } finally {
      await unusablePort.close();
      await apiPort.close();
    }
  });
}

test("findWorkingPort tries a silent port only twice before a later GetUnleashData port", async () => {
  const { findWorkingPort } = await import("./probe.ts");
  const silentPort = await startSilentListener();
  const legacyPort = await startLanguageServerStub({ GetUnleashData: {} });

  try {
    assert.equal(await findWorkingPort([silentPort.port, legacyPort.port], "test-csrf", 200), legacyPort.port);
    // One https and one http attempt, as before GetUserStatus was added.
    assert.equal(silentPort.connections(), 2);
  } finally {
    await silentPort.close();
    await legacyPort.close();
  }
});

test("findWorkingPort reports port_detection_failed when no port answers the API", async () => {
  const { findWorkingPort, AntigravityProbeError } = await import("./probe.ts");
  const otherPort = await startLanguageServerStub({});

  try {
    await assert.rejects(
      findWorkingPort([otherPort.port], "test-csrf", 2000),
      (error) => error instanceof AntigravityProbeError && error.code === "port_detection_failed",
    );
  } finally {
    await otherPort.close();
  }
});

test("a local API error never includes server output in the cached message", async () => {
  const http = await import("node:http");
  const { requestWithFallback, AntigravityProbeError } = await import("./probe.ts");
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.writeHead(500);
      res.end("e".repeat(10_000));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");

  try {
    const context = { httpsPort: address.port, httpPort: address.port, csrfToken: "test-csrf", timeoutMs: 2000 };
    await assert.rejects(
      requestWithFallback({ path: "/x", body: {} }, context),
      (error) => error instanceof AntigravityProbeError && error.code === "api_error" && error.message === "HTTP 500",
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("psArguments lists only the current user's processes", async () => {
  const { psArguments } = await import("./probe.ts");
  assert.deepEqual(psArguments(501), ["-x", "-U", "501", "-o", "pid=,command="]);
  assert.deepEqual(psArguments(undefined), ["-ax", "-o", "pid=,command="]);
});

test("firstPassingPort tests ports together but keeps list order", async () => {
  const { firstPassingPort } = await import("./probe.ts");
  const started: number[] = [];
  const delays: Record<number, number> = { 1: 60, 2: 5, 3: 0 };
  const passing = new Set([2, 3]);
  const port = await firstPassingPort([1, 2, 3], async (candidate) => {
    started.push(candidate);
    await new Promise((resolve) => setTimeout(resolve, delays[candidate]));
    if (candidate === 1) throw new Error("refused");
    return passing.has(candidate);
  });
  // All three start before any answers; 2 wins over the faster 3 because it comes first.
  assert.deepEqual(started, [1, 2, 3]);
  assert.equal(port, 2);
  assert.equal(await firstPassingPort([1], async () => false), null);
});

test("findWorkingPort tests ports in parallel, so silent ports cost one timeout, not one each", async () => {
  const { findWorkingPort } = await import("./probe.ts");
  const silent = await Promise.all([startSilentListener(), startSilentListener(), startSilentListener()]);
  const legacyPort = await startLanguageServerStub({ GetUnleashData: {} });

  try {
    const startedAt = Date.now();
    const port = await findWorkingPort([...silent.map((s) => s.port), legacyPort.port], "test-csrf", 300);
    assert.equal(port, legacyPort.port);
    // Sequential https-then-http would take 3 × 2 × 300ms.
    assert.ok(Date.now() - startedAt < 1000, `took ${Date.now() - startedAt}ms`);
  } finally {
    await Promise.all(silent.map((s) => s.close()));
    await legacyPort.close();
  }
});

test("a partial local reply rejects without waiting for the outer deadline", { timeout: 3000 }, async () => {
  const { createServer } = await import("node:http");
  const { requestWithFallback } = await import("./probe.ts");
  const server = createServer((_req, res) => {
    res.writeHead(200, { "Content-Length": 1500 });
    res.write('{"partial":');
    setTimeout(() => res.destroy(), 10);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    await assert.rejects(
      requestWithFallback(
        { path: "/test", body: {} },
        { httpsPort: address.port, httpPort: address.port, csrfToken: "fixture", timeoutMs: 250 },
      ),
      { code: "network_error" },
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
