/** A minimal client for the T3 Code WebSocket RPC. The server speaks Effect RPC with
 * JSON framing: one JSON message per frame, unary requests answered by an `Exit` message
 * and streams delivering `Chunk` frames acknowledged with `Ack` until `Exit` or `Interrupt`. */

export type RpcConnection = {
  call<T>(
    tag: string,
    payload: unknown,
    timeoutMs?: number,
    options?: { interruptOnTimeout?: boolean },
  ): Promise<T>;
  stream<T>(
    tag: string,
    payload: unknown,
    onChunk: (values: T[], stop: () => void) => void,
    timeoutMs?: number,
  ): Promise<void>;
  close(): void;
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  onChunk?: (values: unknown[]) => void;
};

const OPEN_TIMEOUT_MS = 10_000;
const CALL_TIMEOUT_MS = 60_000;

/** Pulls a readable message out of an encoded Effect cause (including nested trees). */
function describeCause(cause: unknown): string {
  const parts: string[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item);
      }
      return;
    }
    const { _tag, error, defect, left, right, causes } = node as {
      _tag?: string;
      error?: unknown;
      defect?: unknown;
      left?: unknown;
      right?: unknown;
      causes?: unknown;
    };
    if (_tag === "Sequential" || _tag === "Parallel") {
      visit(left);
      visit(right);
      return;
    }
    if (Array.isArray(causes)) {
      visit(causes);
      return;
    }
    const detail = error ?? defect;
    if (detail && typeof detail === "object") {
      const { message, _tag: detailTag } = detail as {
        message?: string;
        _tag?: string;
      };
      parts.push(message ?? detailTag ?? JSON.stringify(detail));
    } else if (detail !== undefined) {
      parts.push(String(detail));
    }
  };
  visit(cause);
  return parts.join("; ") || "The server rejected the request.";
}

export function openRpc(
  url: string,
  openTimeoutMs = OPEN_TIMEOUT_MS,
): Promise<RpcConnection> {
  return new Promise((resolveOpen, rejectOpen) => {
    const socket = new WebSocket(url);
    const pending = new Map<string, Pending>();
    let nextId = 1;
    let opened = false;
    let closed = false;

    const sendFrame = (frame: unknown) => {
      socket.send(JSON.stringify(frame));
    };

    const sendInterrupt = (requestId: string) => {
      if (closed) {
        return;
      }
      try {
        sendFrame({ _tag: "Interrupt", requestId });
      } catch {
        // socket is already closing
      }
    };

    const failAll = (error: Error) => {
      for (const entry of pending.values()) {
        entry.reject(error);
      }
      pending.clear();
    };

    const openTimer = setTimeout(() => {
      if (!opened) {
        socket.close();
        rejectOpen(new Error("Timed out opening the T3 Code WebSocket."));
      }
    }, openTimeoutMs);

    const handle = (message: unknown) => {
      if (!message || typeof message !== "object") {
        return;
      }
      const { _tag, requestId, exit, values } = message as {
        _tag?: string;
        requestId?: string | number;
        exit?: { _tag?: string; value?: unknown; cause?: unknown };
        values?: unknown[];
      };
      if (_tag === "Ping") {
        try {
          sendFrame({ _tag: "Pong" });
        } catch {
          // socket closing
        }
        return;
      }
      if (requestId === undefined) {
        return;
      }
      const key = String(requestId);
      const entry = pending.get(key);
      if (!entry) {
        return;
      }
      if (_tag === "Chunk") {
        entry.onChunk?.(Array.isArray(values) ? values : []);
        return;
      }
      if (_tag !== "Exit" || !exit) {
        return;
      }
      pending.delete(key);
      if (exit._tag === "Success") {
        entry.resolve(exit.value);
      } else {
        entry.reject(new Error(describeCause(exit.cause)));
      }
    };

    socket.onopen = () => {
      opened = true;
      clearTimeout(openTimer);
      resolveOpen({
        call: <T>(
          tag: string,
          payload: unknown,
          timeoutMs = CALL_TIMEOUT_MS,
          options?: { interruptOnTimeout?: boolean },
        ) =>
          new Promise<T>((resolve, reject) => {
            if (closed) {
              reject(new Error("The T3 Code WebSocket is closed."));
              return;
            }
            const id = String(nextId++);
            let settled = false;
            const cleanup = () => {
              clearTimeout(timer);
              pending.delete(id);
            };
            const timer = setTimeout(() => {
              if (settled) {
                return;
              }
              settled = true;
              cleanup();
              if (options?.interruptOnTimeout) {
                sendInterrupt(id);
              }
              reject(new Error(`T3 Code did not answer ${tag} in time.`));
            }, timeoutMs);
            pending.set(id, {
              resolve: (value) => {
                if (settled) {
                  return;
                }
                settled = true;
                cleanup();
                resolve(value as T);
              },
              reject: (error) => {
                if (settled) {
                  return;
                }
                settled = true;
                cleanup();
                reject(error);
              },
            });
            try {
              sendFrame({
                _tag: "Request",
                id,
                tag,
                payload,
                headers: [],
              });
            } catch (error) {
              settled = true;
              cleanup();
              reject(error instanceof Error ? error : new Error(String(error)));
            }
          }),
        stream: <T>(
          tag: string,
          payload: unknown,
          onChunk: (values: T[], stop: () => void) => void,
          timeoutMs = CALL_TIMEOUT_MS,
        ) =>
          new Promise<void>((resolve, reject) => {
            if (closed) {
              reject(new Error("The T3 Code WebSocket is closed."));
              return;
            }
            const id = String(nextId++);
            let settled = false;
            const cleanup = () => {
              clearTimeout(timer);
              pending.delete(id);
            };
            const finish = () => {
              if (settled) {
                return;
              }
              settled = true;
              cleanup();
              sendInterrupt(id);
              resolve();
            };
            const timer = setTimeout(() => {
              if (settled) {
                return;
              }
              settled = true;
              cleanup();
              sendInterrupt(id);
              reject(new Error(`T3 Code stream ${tag} timed out.`));
            }, timeoutMs);
            pending.set(id, {
              resolve: () => {
                if (settled) {
                  return;
                }
                settled = true;
                cleanup();
                resolve();
              },
              reject: (error) => {
                if (settled) {
                  return;
                }
                settled = true;
                cleanup();
                reject(error);
              },
              onChunk: (values) => {
                if (settled) {
                  return;
                }
                try {
                  onChunk(values as T[], finish);
                } catch (error) {
                  settled = true;
                  cleanup();
                  sendInterrupt(id);
                  reject(
                    error instanceof Error ? error : new Error(String(error)),
                  );
                  return;
                }
                if (!settled && !closed) {
                  try {
                    sendFrame({ _tag: "Ack", requestId: id });
                  } catch (error) {
                    settled = true;
                    cleanup();
                    reject(
                      error instanceof Error ? error : new Error(String(error)),
                    );
                  }
                }
              },
            });
            try {
              sendFrame({
                _tag: "Request",
                id,
                tag,
                payload,
                headers: [],
              });
            } catch (error) {
              settled = true;
              cleanup();
              reject(error instanceof Error ? error : new Error(String(error)));
            }
          }),
        close: () => socket.close(),
      });
    };

    socket.onmessage = (event) => {
      try {
        const parsed: unknown = JSON.parse(String(event.data));
        for (const message of Array.isArray(parsed) ? parsed : [parsed]) {
          handle(message);
        }
      } catch {
        // a frame this client cannot read is not an answer to anything it asked
      }
    };

    socket.onerror = () => {
      if (!opened) {
        clearTimeout(openTimer);
        rejectOpen(new Error("Could not open the T3 Code WebSocket."));
      }
    };

    socket.onclose = () => {
      closed = true;
      clearTimeout(openTimer);
      if (!opened) {
        rejectOpen(new Error("The T3 Code WebSocket closed before it opened."));
      }
      failAll(new Error("The T3 Code WebSocket closed mid-request."));
    };
  });
}
