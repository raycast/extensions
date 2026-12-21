import { baseUrl, getHealth, HttpError, isLocalServer, ServerDownError, serverApp } from "../lib/osaurus";
import { formatBytes } from "../lib/huggingface";

// Whether the server answers, and what it's doing. A stopped server is an answer, not an error.
export default async function tool() {
  try {
    const health = await getHealth();
    const app = await serverApp();
    return {
      running: true,
      status: health.status,
      app: app
        ?.split("/")
        .pop()
        ?.replace(/\.app$/, ""),
      remote: !isLocalServer(),
      currentModel: health.current_model,
      loadedModels: health.loaded,
      residentModels: health.resident_models,
      activeChats: health.chat_active,
      activeRequests: health.http_inflight,
      chip: health.hardware?.chip,
      memory: health.hardware?.physical_memory_bytes ? formatBytes(health.hardware.physical_memory_bytes) : undefined,
    };
  } catch (error) {
    // From here, a remote server that doesn't answer (refused or timed out) may still be running.
    // A malformed Server URL also reads as not local; let its own message through.
    if (!isLocalServer() && URL.canParse(baseUrl()) && !(error instanceof HttpError))
      return { running: "unknown", message: "The server on the other Mac didn't answer" };
    if (error instanceof ServerDownError) return { running: false };
    throw error;
  }
}
