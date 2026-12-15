import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("node:dgram", () => ({ createSocket: vi.fn() }));
vi.mock("node:os", () => ({ networkInterfaces: vi.fn() }));

import { createSocket } from "node:dgram";
import { networkInterfaces } from "node:os";
import { broadcastDiscover, broadcastDiscoverAll } from "./ssdp";

type MessageHandler = (msg: Buffer, rinfo: { address: string; port: number }) => void;

function makeSocketMock() {
  const handlers: { message?: MessageHandler; error?: (err: Error) => void } = {};
  const socket = {
    on: vi.fn((event: "message" | "error", handler: never) => {
      handlers[event] = handler;
    }),
    bind: vi.fn((_port: number, _addr: string | undefined, callback: () => void) => callback()),
    setBroadcast: vi.fn(),
    setMulticastInterface: vi.fn(),
    send: vi.fn(
      (_packet: Buffer, _o: number, _l: number, _port: number, _host: string, callback: (err: Error | null) => void) =>
        callback(null),
    ),
    close: vi.fn(),
  };
  return { socket, handlers };
}

function mockLocalIP(address: string | undefined) {
  vi.mocked(networkInterfaces).mockReturnValue(
    address
      ? ({
          en0: [
            {
              address,
              netmask: "255.255.255.0",
              family: "IPv4",
              internal: false,
              mac: "00:00:00:00:00:00",
              scopeid: undefined,
              cidr: `${address}/24`,
            },
          ],
        } as unknown as ReturnType<typeof networkInterfaces>)
      : {},
  );
}

function wiiMResponse(ip: string, service = "urn:schemas-wiimu-com:service:PlayQueue:1") {
  return Buffer.from(
    ["HTTP/1.1 200 OK", `LOCATION: http://${ip}:49152/description.xml`, `ST: ${service}`, "", ""].join("\r\n"),
  );
}

describe("WiiM - SSDP discovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("broadcastDiscover", () => {
    test("should force multicast egress through the local network interface", async () => {
      const { socket, handlers } = makeSocketMock();
      vi.mocked(createSocket).mockReturnValue(socket as never);
      mockLocalIP("192.168.1.100");

      const pending = broadcastDiscover();
      handlers.message?.(wiiMResponse("192.168.1.140"), { address: "192.168.1.140", port: 47655 });

      await expect(pending).resolves.toEqual({ ip: "192.168.1.140", port: 443 });
      expect(socket.setMulticastInterface).toHaveBeenCalledWith("192.168.1.100");
      expect(socket.setMulticastInterface.mock.invocationCallOrder[0]).toBeLessThan(
        socket.send.mock.invocationCallOrder[0],
      );
    });

    test("should skip setMulticastInterface when no local IP is available", async () => {
      const { socket, handlers } = makeSocketMock();
      vi.mocked(createSocket).mockReturnValue(socket as never);
      mockLocalIP(undefined);

      const pending = broadcastDiscover();
      handlers.message?.(wiiMResponse("192.168.1.140"), { address: "192.168.1.140", port: 47655 });

      await expect(pending).resolves.toEqual({ ip: "192.168.1.140", port: 443 });
      expect(socket.setMulticastInterface).not.toHaveBeenCalled();
    });
  });

  describe("broadcastDiscoverAll", () => {
    test("should force multicast egress through the local network interface", async () => {
      vi.useFakeTimers();
      try {
        const { socket, handlers } = makeSocketMock();
        vi.mocked(createSocket).mockReturnValue(socket as never);
        mockLocalIP("192.168.1.100");

        const pending = broadcastDiscoverAll();
        handlers.message?.(wiiMResponse("192.168.1.140"), { address: "192.168.1.140", port: 47655 });
        await vi.advanceTimersByTimeAsync(10000);

        await expect(pending).resolves.toEqual([{ ip: "192.168.1.140", port: 443 }]);
        expect(socket.setMulticastInterface).toHaveBeenCalledWith("192.168.1.100");
        expect(socket.setMulticastInterface.mock.invocationCallOrder[0]).toBeLessThan(
          socket.send.mock.invocationCallOrder[0],
        );
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
