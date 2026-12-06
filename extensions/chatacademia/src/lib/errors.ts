import { ChatAcademiaError } from "./mcp-protocol";

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

// The message without a leading copy of the title ("Too many requests. Wait a
// minute…" under the title "Too many requests" reads as a stutter).
export function errorDetail(error: unknown): string {
  const message = errorMessage(error);
  const title = errorTitle(error);
  if (!message.toLowerCase().startsWith(title.toLowerCase())) return message;
  const rest = message.slice(title.length).replace(/^[\s.:,;!-]+/, "");
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : message;
}

export function errorTitle(error: unknown): string {
  if (!(error instanceof ChatAcademiaError)) return "Something went wrong";
  switch (error.kind) {
    case "plan":
      return "No active ChatAcademia plan";
    case "credits":
      return "Not enough credits";
    case "rate-limit":
      return "Too many requests";
    case "auth":
      return "Sign in required";
    case "input":
      return "Check your input";
    case "unavailable":
      return "ChatAcademia is unavailable";
    default:
      return "Request failed";
  }
}
