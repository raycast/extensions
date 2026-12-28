import http from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";
import { Guard, pinned, publicOnly } from "./safe-fetch.js";

// yt-dlp, asked to read a page, looks names up and follows redirects by itself, out of reach of the checks in
// safe-fetch.ts: a page could send it to the router or to a service on this computer. Sent through this proxy it asks
// here for every address first. Each is checked as `safeFetch` checks its own, and the connection goes to the address
// that was checked. A safe connection is only passed along: what is said in it stays between yt-dlp and the site.

export type GuardedProxy = { url: string; close: () => void };

/** Headers between a program and its proxy: none of the site's business. */
const FOR_THE_PROXY = ["proxy-connection", "proxy-authorization", "connection", "keep-alive"];

/** A proxy on this computer, for one program, that connects only where `guard` lets it. The caller closes it. */
export async function guardedProxy(guard: Guard = publicOnly): Promise<GuardedProxy> {
  const open = new Set<Duplex>();
  const keep = (socket: Duplex) => {
    open.add(socket);
    socket.once("close", () => open.delete(socket));
  };

  const server = http.createServer((request, response) => {
    const refuse = (status: number) => (response.headersSent ? response.destroy() : response.writeHead(status).end());
    const url = URL.canParse(request.url ?? "") ? new URL(request.url!) : undefined;
    if (url?.protocol !== "http:") return void refuse(400);
    guard(url.hostname.replace(/^\[|\]$/g, "")).then(
      (targets) => {
        const headers = { ...request.headers };
        for (const name of FOR_THE_PROXY) delete headers[name];
        const onward = http.request(
          {
            hostname: url.hostname,
            port: url.port || undefined,
            path: `${url.pathname}${url.search}`,
            method: request.method,
            headers,
            agent: false,
            lookup: pinned(targets),
          },
          (answer) => {
            response.writeHead(answer.statusCode ?? 502, answer.headers);
            answer.on("error", () => response.destroy());
            answer.pipe(response);
          },
        );
        onward.on("error", () => refuse(502));
        response.on("close", () => onward.destroy());
        request.pipe(onward);
      },
      () => refuse(403),
    );
  });

  server.on("connect", (request, socket, head) => {
    const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\n\r\n`);
    socket.on("error", () => socket.destroy());
    const to = /^(?:\[([\da-f:.]+)\]|([^:[\]]+)):(\d{1,5})$/i.exec(request.url ?? "");
    const port = Number(to?.[3]);
    if (!to || port < 1 || port > 65_535) return void refuse("400 Bad Request");
    const host = to[1] ?? to[2];
    guard(host).then(
      (targets) => {
        if (socket.destroyed) return;
        const onward = net.connect({ host, port, lookup: pinned(targets) });
        keep(onward);
        let through = false;
        onward.once("connect", () => {
          through = true;
          socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
          if (head.length > 0) onward.write(head);
          socket.pipe(onward).pipe(socket);
        });
        onward.on("error", () => (through ? socket.destroy() : refuse("502 Bad Gateway")));
        socket.on("close", () => onward.destroy());
      },
      () => refuse("403 Forbidden"),
    );
  });

  server.on("connection", keep);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`,
    close: () => {
      server.close();
      for (const socket of open) socket.destroy();
    },
  };
}

/** `env` without a proxy of its own, and without exceptions from the one that is given (`NO_PROXY`). */
export function withoutProxies(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !/^(?:all|https?|no|ftp|socks)_proxy$/i.test(name)));
}
