// A fake Lumantir MCP endpoint for the tests: same wire format, synthetic data. No network, no real key.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const FIX = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8"));
export const KEY = "lum_test_key";
const PAID = new Set(["ceu", "navios", "tensao"]);

export class FakeServer {
  constructor({ plan = "entry", sse = false } = {}) {
    this.plan = plan;
    this.sse = sse;
    this.calls = [];
    this.server = createServer((req, res) => this.handle(req, res));
  }

  /** Start listening on a random local port. */
  async start() {
    await new Promise((ok) => this.server.listen(0, "127.0.0.1", ok));
    this.url = `http://127.0.0.1:${this.server.address().port}/mcp`;
    return this;
  }

  handle(req, res) {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : {};
      this.calls.push({ headers: req.headers, body });
      if (req.headers.authorization !== `Bearer ${KEY}`) return this.send(res, 401, { error: "invalid_token" });
      const name = body.params.name;
      const args = body.params.arguments || {};
      this.send(res, 200, { jsonrpc: "2.0", id: body.id, result: this.answer(name, args) });
    });
  }

  send(res, status, obj) {
    let raw, ctype;
    if (this.sse && status === 200) {
      raw = "event: message\ndata: " + JSON.stringify(obj) + "\n\n";
      ctype = "text/event-stream";
    } else {
      raw = JSON.stringify(obj);
      ctype = "application/json";
    }
    res.writeHead(status, { "Content-Type": ctype, "Content-Length": Buffer.byteLength(raw) });
    res.end(raw);
  }

  answer(name, args) {
    const err = (t) => ({ content: [{ type: "text", text: t }], isError: true });
    if (name === "e_se") return err("Unknown tool: e_se");
    if (PAID.has(name) && this.plan === "entry")
      return err(`The \`${name}\` tool requires a paid plan (Agents or MCP Business). See plans at https://lumantir.com/en/agente/`);
    let key = name;
    if (name === "guerras" && args.pais) key = ["taiwan", "twn"].includes(String(args.pais).toLowerCase()) ? "guerras_pais" : "guerras_sem";
    if (name === "mercados" && args.busca && !["gold", "oil"].includes(String(args.busca).toLowerCase())) key = "mercados_vazio";
    if (name === "previsoes" && args.busca && !["oil", "strait", "shipping"].includes(String(args.busca).toLowerCase()))
      key = "previsoes_vazio";
    const data = { ...FIX[key], licenca: { ref: "test" } };
    return { content: [{ type: "text", text: JSON.stringify(data) }], isError: false };
  }

  tools() {
    return this.calls.map((c) => c.body.params.name);
  }

  async close() {
    this.server.closeAllConnections?.();
    await new Promise((ok) => this.server.close(ok));
  }
}

/** Start a fake server; remember to `await s.close()`. */
export async function startFake(opts) {
  return new FakeServer(opts).start();
}
