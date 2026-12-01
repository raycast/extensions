import { describe, expect, it } from "vitest";
import {
  ChatAcademiaError,
  classifyToolError,
  compactArguments,
  errorForHttpStatus,
  parseRpcBody,
  unwrapToolResult,
} from "../src/lib/mcp-protocol";

describe("parseRpcBody", () => {
  it("parses JSON and the last SSE data line", () => {
    expect(parseRpcBody('{"jsonrpc":"2.0","id":1,"result":{}}', "application/json").id).toBe(1);
    expect(parseRpcBody('event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{}}\n\n', "text/event-stream").id).toBe(2);
  });
  it("throws a ChatAcademiaError on empty or invalid bodies", () => {
    expect(() => parseRpcBody("", "application/json")).toThrow(ChatAcademiaError);
    expect(() => parseRpcBody("<html>", "text/html")).toThrow("unexpected response");
  });
});

describe("unwrapToolResult", () => {
  it("returns structured content", () => {
    expect(unwrapToolResult({ jsonrpc: "2.0", result: { structuredContent: { papers: [] } } })).toEqual({ papers: [] });
  });
  it("falls back to JSON text, then plain text", () => {
    expect(unwrapToolResult({ jsonrpc: "2.0", result: { content: [{ type: "text", text: '{"a":1}' }] } })).toEqual({ a: 1 });
    expect(unwrapToolResult({ jsonrpc: "2.0", result: { content: [{ type: "text", text: "hello" }] } })).toEqual({ text: "hello" });
  });
  it("throws the server message for tool errors, classified", () => {
    const noPlan = "You don't have an active ChatAcademia plan yet. Open https://app.chatacademia.com to get started.";
    try {
      unwrapToolResult({ jsonrpc: "2.0", result: { isError: true, content: [{ type: "text", text: noPlan }] } });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ChatAcademiaError);
      expect((error as ChatAcademiaError).kind).toBe("plan");
      expect((error as ChatAcademiaError).message).toBe(noPlan);
    }
  });
  it("throws JSON-RPC errors; invalid params are input errors", () => {
    expect(() => unwrapToolResult({ jsonrpc: "2.0", error: { code: -32602, message: "bad" } })).toThrow("bad");
    try {
      unwrapToolResult({ jsonrpc: "2.0", error: { code: -32602, message: "bad" } });
    } catch (error) {
      expect((error as ChatAcademiaError).kind).toBe("input");
    }
  });
});

describe("classifyToolError", () => {
  it("recognizes plan, credits, rate limit, auth and unavailable", () => {
    expect(classifyToolError("This ChatAcademia account has used its free starter credits and has no active plan yet.")).toBe("plan");
    expect(classifyToolError("Not enough credits for this request.")).toBe("credits");
    expect(classifyToolError("Rate limit reached")).toBe("rate-limit");
    expect(classifyToolError("Please sign in again")).toBe("auth");
    expect(classifyToolError("The paper source is temporarily unavailable")).toBe("unavailable");
    expect(classifyToolError("Something odd")).toBe("unknown");
  });
});

describe("errorForHttpStatus", () => {
  it("maps statuses to user-facing errors", () => {
    expect(errorForHttpStatus(401, "").kind).toBe("auth");
    expect(errorForHttpStatus(403, "").kind).toBe("auth");
    expect(errorForHttpStatus(429, "").kind).toBe("rate-limit");
    expect(errorForHttpStatus(502, "").kind).toBe("unavailable");
    expect(errorForHttpStatus(418, "teapot").message).toBe("ChatAcademia answered 418: teapot");
  });
});

describe("compactArguments", () => {
  it("drops empty optional values and trims strings", () => {
    expect(compactArguments({ a: " x ", b: "", c: undefined, d: [], e: [1], f: 0, g: null })).toEqual({ a: "x", e: [1], f: 0 });
  });
});
