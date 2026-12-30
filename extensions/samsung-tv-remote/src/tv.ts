import { devices, TV } from "./devices";
import { local } from "./discovery";
import tls from "node:tls";
import WS from "ws";
let current: WS | undefined;
let target: TV | undefined;
let connection: Promise<WS> | undefined;
export function close() {
  target = undefined;
  current?.terminate();
  current = undefined;
  connection = undefined;
}
export function connect() {
  if (!connection) {
    const pending = devices().then(async ([tv]) => {
      if (connection !== pending) throw Error("TV selection changed");
      if (!tv) throw Error("Open Manage Samsung TVs to pair");
      const { socket } = await open(tv.ip, tv);
      if (connection !== pending || current !== socket)
        throw Error("TV selection changed");
      target = tv;
      socket.once("close", () => {
        if (connection === pending) connection = undefined;
      });
      return socket;
    });
    connection = pending;
    pending.catch(() => {
      if (connection === pending) connection = undefined;
    });
  }
  return connection;
}
export async function pair(ip: string, name: string, signal: AbortSignal) {
  const { socket, tv } = await open(ip, undefined, name, signal);
  socket.close();
  signal.throwIfAborted();
  return tv;
}
function open(ip: string, saved?: TV, name = ip, signal?: AbortSignal) {
  return new Promise<{ socket: WS; tv: TV }>((resolve, reject) => {
    signal?.throwIfAborted();
    if (!local(ip)) throw Error("Enter a private IPv4 address");
    let fingerprint = "";
    const query = new URLSearchParams({
      name: Buffer.from("Raycast TV Remote").toString("base64"),
    });
    if (saved) query.set("token", saved.token);
    const socket = new WS(
      "wss://" + ip + ":8002/api/v2/channels/samsung.remote.control?" + query,
      {
        perMessageDeflate: false,
        handshakeTimeout: 6000,
        createConnection: () => {
          const stream = tls.connect({
            host: ip,
            port: 8002,
            rejectUnauthorized: false,
          });
          // Samsung uses self-signed certificates. Hold the HTTP upgrade until the pin matches.
          stream.cork();
          stream.once("secureConnect", () => {
            fingerprint = stream.getPeerCertificate().fingerprint256;
            if (!fingerprint || (saved && saved.fingerprint !== fingerprint)) {
              reject(
                Error(
                  "TV certificate changed. Verify the address and pair again.",
                ),
              );
              stream.destroy(new Error("Certificate mismatch"));
            } else stream.uncork();
          });
          return stream;
        },
      },
    );
    if (saved) current = socket;
    const abort = () => {
      reject(Error("Pairing canceled"));
      socket.terminate();
    };
    signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(
      () => {
        reject(Error("TV timed out. Check power and pairing permissions."));
        socket.terminate();
      },
      saved ? 9000 : 60000,
    );
    socket.on("error", () =>
      reject(Error("Cannot reach TV. Check Wi-Fi and IP Remote.")),
    );
    socket.on("close", () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(Error("TV disconnected"));
    });
    socket.on("message", (raw) => {
      try {
        const { event, data } = JSON.parse(raw.toString());
        if (event === "ms.channel.connect") {
          clearTimeout(timer);
          const token = saved?.token ?? data?.token;
          if (!token || !fingerprint) throw Error();
          resolve({
            socket,
            tv: { name, ip, token: String(token), fingerprint },
          });
        } else if (
          event === "ms.channel.unauthorized" ||
          event === "ms.channel.timeOut"
        )
          throw Error();
      } catch {
        reject(
          Error("Pairing failed. Check the TV device list and try again."),
        );
        socket.terminate();
      }
    });
  });
}
export async function send(key: string) {
  const socket = await connect();
  // Another Raycast command can change storage while this socket is opening.
  const [selected] = await devices();
  if (
    socket !== current ||
    !selected ||
    selected.ip !== target?.ip ||
    selected.token !== target.token ||
    selected.fingerprint !== target.fingerprint
  ) {
    if (socket === current) close();
    throw Error("TV selection changed. Try again.");
  }
  await new Promise<void>((resolve, reject) =>
    socket.send(
      JSON.stringify({
        method: "ms.remote.control",
        params: {
          Cmd: "Click",
          DataOfCmd: "KEY_" + key,
          Option: "false",
          TypeOfRemote: "SendRemoteKey",
        },
      }),
      (err) => (err ? reject(err) : resolve()),
    ),
  );
}
