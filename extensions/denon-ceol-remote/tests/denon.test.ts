import {
  nextMuteCommand,
  readControlStatus,
  sendControl,
} from "../src/lib/control";
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { queryStatus, sendCommand, sendCommands } from "../src/lib/denon";

const servers: net.Server[] = [];

async function startServer(
  onData: (socket: net.Socket, data: string) => void,
): Promise<{ host: string; port: number }> {
  const server = net.createServer((socket) => {
    socket.on("data", (buffer) => onData(socket, buffer.toString("ascii")));
  });

  servers.push(server);

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Test server did not expose a TCP port");
  }

  return { host: "127.0.0.1", port: address.port };
}

async function startConnectionServer(
  onConnection: (socket: net.Socket) => void,
): Promise<{ host: string; port: number }> {
  const server = net.createServer(onConnection);

  servers.push(server);

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Test server did not expose a TCP port");
  }

  return { host: "127.0.0.1", port: address.port };
}

async function getClosedEndpoint(): Promise<{ host: string; port: number }> {
  const server = net.createServer();

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Test server did not expose a TCP port");
  }

  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });

  return { host: "127.0.0.1", port: address.port };
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
});

describe("sendCommand", () => {
  it("sends a CR-terminated action command without returning responses", async () => {
    let resolveReceived: () => void;
    const receivedCommand = new Promise<void>((resolve) => {
      resolveReceived = resolve;
    });
    const endpoint = await startServer((socket, data) => {
      expect(data).toBe("MVUP\r");
      socket.end();
      resolveReceived();
    });

    await expect(
      sendCommand({ ...endpoint, timeoutMs: 1000 }, "MVUP"),
    ).resolves.toBeUndefined();
    await receivedCommand;
  });

  it("resolves after sending an action command without waiting for a response", async () => {
    const received: string[] = [];
    let resolveReceived: () => void;
    const receivedCommand = new Promise<void>((resolve) => {
      resolveReceived = resolve;
    });
    const endpoint = await startServer((_socket, data) => {
      received.push(data);
      resolveReceived();
    });

    await expect(
      sendCommand({ ...endpoint, timeoutMs: 50 }, "SIIRADIO"),
    ).resolves.toBeUndefined();
    await receivedCommand;
    expect(received).toEqual(["SIIRADIO\r"]);
  });

  it("waits for the receiver to release its slot after a write", async () => {
    let released = false;
    const server = net.createServer({ allowHalfOpen: true }, (socket) => {
      socket.resume();
      socket.on("end", () =>
        setTimeout(() => {
          released = true;
          socket.end("MV12\r");
        }, 30),
      );
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = server.address() as net.AddressInfo;
    await sendCommand({ host: "127.0.0.1", port, timeoutMs: 1000 }, "MVUP");
    expect(released).toBe(true);
  });

  it("never repeats a written action if the receiver fails to close", async () => {
    const received: string[] = [];
    const peers: net.Socket[] = [];
    const server = net.createServer({ allowHalfOpen: true }, (socket) => {
      peers.push(socket);
      socket.on("data", (data) => received.push(data.toString()));
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = server.address() as net.AddressInfo;
    try {
      await expect(
        sendCommand({ host: "127.0.0.1", port, timeoutMs: 100 }, "MVUP"),
      ).rejects.toThrow("Timed out");
      expect(received).toEqual(["MVUP\r"]);
    } finally {
      for (const peer of peers) peer.destroy();
    }
  });

  it("reconnects once after refusal before writing", async () => {
    const endpoint = await getClosedEndpoint();
    const received: string[] = [];
    const server = net.createServer((socket) =>
      socket.on("data", (data) => received.push(data.toString())),
    );
    servers.push(server);
    const start = setTimeout(
      () => server.listen(endpoint.port, endpoint.host),
      50,
    );
    try {
      await sendCommand({ ...endpoint, timeoutMs: 1000 }, "MVUP");
      expect(received).toEqual(["MVUP\r"]);
    } finally {
      clearTimeout(start);
    }
  });

  it("rejects when the receiver connection fails", async () => {
    const endpoint = await getClosedEndpoint();

    await expect(
      sendCommand({ ...endpoint, timeoutMs: 1000 }, "MVUP"),
    ).rejects.toThrow("Could not connect to Denon CEOL receiver");
  });
});

describe("sendCommands", () => {
  it("sends commands sequentially on one connection", async () => {
    const received: string[] = [];
    const endpoint = await startServer((socket, data) => {
      received.push(data);
      if (data === "PW?\r") socket.write("PW?\rPWON\rMV11\r");
      if (data === "MV?\r") socket.write("MV99\rMV09\rMVMAX 60\r");
      if (data === "MU?\r") socket.write("MUOFF\r");

      if (received.length === 3) {
        socket.end();
      }
    });

    await expect(
      sendCommands({ ...endpoint, timeoutMs: 1000 }, ["PW?", "MV?", "MU?"]),
    ).resolves.toEqual(["PWON", "MV09", "MUOFF"]);
    expect(received).toEqual(["PW?\r", "MV?\r", "MU?\r"]);
  });

  it("waits for a full CR-terminated response before sending the next command", async () => {
    const received: string[] = [];
    const endpoint = await startServer((socket, data) => {
      received.push(data);

      if (data === "PW?\r") {
        socket.write("PW");
        setTimeout(() => socket.write("ON\r"), 10);
        return;
      }

      if (data === "MV?\r") {
        socket.write("MV05\r");
        socket.end();
      }
    });

    await expect(
      sendCommands({ ...endpoint, timeoutMs: 1000 }, ["PW?", "MV?"]),
    ).resolves.toEqual(["PWON", "MV05"]);
    expect(received).toEqual(["PW?\r", "MV?\r"]);
  });

  it("rejects when the receiver closes before all responses arrive", async () => {
    const endpoint = await startServer((socket) => {
      socket.end();
    });

    await expect(
      sendCommands({ ...endpoint, timeoutMs: 1000 }, ["PW?"]),
    ).rejects.toThrow("Connection closed before Denon CEOL receiver responded");
  });
});

describe("queryStatus", () => {
  it("parses status by response prefix and ignores unrelated lines", async () => {
    const endpoint = await startServer((socket, data) => {
      if (data === "PW?\r") {
        socket.write("SIUSB/IPOD\rPWON\r");
        return;
      }

      if (data === "MV?\r") {
        socket.write("MV09\r");
        return;
      }

      if (data === "MU?\r") {
        socket.write("MUOFF\r");
      }
      if (data === "SI?\r") {
        socket.end("SI?\rSIAUXD\r");
      }
    });

    await expect(
      queryStatus({ ...endpoint, timeoutMs: 1000 }),
    ).resolves.toEqual({
      power: "on",
      volume: 9,
      muted: false,
      input: "AUXD",
    });
  });

  it("retries once when the first status connection closes before responding", async () => {
    let connectionCount = 0;
    const endpoint = await startConnectionServer((socket) => {
      connectionCount += 1;

      if (connectionCount === 1) {
        socket.destroy();
        return;
      }

      socket.on("data", (buffer) => {
        const data = buffer.toString("ascii");

        if (data === "PW?\r") {
          socket.write("PWON\r");
          return;
        }

        if (data === "MV?\r") {
          socket.write("MV09\r");
          return;
        }

        if (data === "MU?\r") {
          socket.write("MUOFF\r");
        }
        if (data === "SI?\r") {
          socket.end("SI?\rSIAUXD\r");
        }
      });
    });

    await expect(
      queryStatus({ ...endpoint, timeoutMs: 1000 }),
    ).resolves.toEqual({
      power: "on",
      volume: 9,
      muted: false,
      input: "AUXD",
    });
    expect(connectionCount).toBe(2);
  });
});

describe("Remote mute", () => {
  it.each([true, false])(
    "toggles from live mute %s and tolerates a stale first reading",
    async (muted) => {
      const before = muted ? "MUON" : "MUOFF";
      const after = muted ? "MUOFF" : "MUON";
      const writes: string[] = [];
      let reads = 0;
      const endpoint = await startServer((socket, data) => {
        const command = data.trim();
        if (command === "MU?")
          socket.write((++reads <= 2 ? before : after) + "\r");
        else if (command === "PW?") socket.write("PWON\r");
        else if (command === "MV?") socket.write("MV10\r");
        else if (command === "SI?") socket.write("SICD\r");
        else writes.push(command);
      });
      const prefs = { ...endpoint, timeoutMs: 1000, maxSetVolume: 25 };
      const command = await nextMuteCommand(prefs);
      await sendControl(prefs, command);
      const result = await readControlStatus(prefs, command);
      expect(writes).toEqual([after]);
      expect(result.muteConfirmed).toBe(true);
      expect(result.status.muted).toBe(!muted);
    },
  );
});
