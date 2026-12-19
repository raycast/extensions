import WebSocket from "ws";

export interface Session {
  origin: string;
  token: string;
  expires: number;
}

type Reply = {
  _tag: string;
  requestId: string;
  values?: unknown[];
  exit?: { _tag: string; value?: unknown };
};

// T3 Code uses Effect RPC's JSON transport. Each stream lives until this socket closes.
export class Rpc {
  private id = 0;
  private handlers = new Map<string, (message: Reply) => void>();
  private socket: WebSocket;

  constructor(session: Session, onOpen: (rpc: Rpc) => void, onClose: (unauthorized: boolean) => void) {
    const url = new URL("/ws?orchestrationProtocol=2", session.origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const socket = (this.socket = new WebSocket(url, {
      headers: { Authorization: "Bearer " + session.token },
      handshakeTimeout: 4500,
    }));
    let unauthorized = false;
    let heartbeat: NodeJS.Timeout | undefined;
    let alive = true;
    socket.on("pong", () => {
      alive = true;
    });
    socket.on("open", () => {
      heartbeat = setInterval(() => {
        if (!alive) return socket.terminate();
        alive = false;
        socket.ping();
      }, 15000);
      onOpen(this);
    });
    socket.on("error", (error) => {
      unauthorized = /server response: (401|403)/.test(error.message);
    });
    socket.on("close", () => {
      clearInterval(heartbeat);
      for (const [requestId, handler] of this.handlers) handler({ _tag: "Exit", requestId });
      this.handlers.clear();
      onClose(unauthorized);
    });
    socket.on("message", (raw) => {
      try {
        const data = JSON.parse(raw.toString());
        for (const msg of Array.isArray(data) ? data : [data]) {
          if (msg._tag === "Pong") continue;
          this.handlers.get(msg.requestId)?.(msg);
          if (msg._tag === "Exit") this.handlers.delete(msg.requestId);
        }
      } catch {
        socket.terminate();
      }
    });
  }

  private send(tag: string, payload: object, handler: (message: Reply) => void) {
    const id = String(++this.id);
    this.handlers.set(id, handler);
    this.socket.send(JSON.stringify({ _tag: "Request", id, tag, payload, headers: [] }));
    return id;
  }

  subscribe<T>(tag: string, payload: object, receive: (value: T) => void) {
    this.send(tag, payload, (msg) => {
      if (msg._tag === "Exit") this.close();
      for (const value of msg.values ?? []) receive(value as T);
    });
  }

  request<T>(tag: string, payload: object = {}, timeout = 8000) {
    return new Promise<T>((resolve, reject) => {
      const id = this.send(tag, payload, (msg) => {
        clearTimeout(timer);
        if (msg.exit?._tag === "Success") resolve(msg.exit.value as T);
        else reject(new Error("T3 Code could not complete " + tag));
      });
      const timer = setTimeout(() => {
        this.handlers.delete(id);
        reject(new Error("T3 Code timed out"));
      }, timeout);
    });
  }

  close() {
    if (this.socket.readyState !== WebSocket.CLOSED) this.socket.terminate();
  }
}
