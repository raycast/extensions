export type RpcMessage = {
  id?: string | number;
  result?: {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content?: { type: string; text?: string }[];
  };
  error?: { code: number; message: string };
};

// The server answers one tool call per POST with no handshake, as JSON or as an SSE stream.
export async function readReply(res: Response, id: string): Promise<RpcMessage> {
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("text/event-stream")) return (await res.json()) as RpcMessage;
  const text = await res.text();
  for (const event of text.split(/\r?\n\r?\n/)) {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) continue;
    const message = JSON.parse(data) as RpcMessage;
    if (message.id === id) return message;
  }
  throw new Error("Corsair's reply ended without an answer.");
}
