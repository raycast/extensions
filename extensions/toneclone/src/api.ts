import { authorize, rejectCredential } from "./auth";
import { environment, getPreferenceValues } from "@raycast/api";
import {
  Persona,
  KnowledgeCard,
  QueryRequest,
  QueryResponse,
  QueryPreset,
  RewriteRequest,
  HumanizeRequest,
  FileUploadResponse,
  TextUploadRequest,
  AssociateFilesRequest,
  APIError,
  FILE_SOURCE_RAYCAST,
} from "./types";
import { getClientInfo } from "./client-info";
import { normalizeBaseUrl } from "./base-url";
import { DEFAULT_REWRITE_INSTRUCTIONS } from "./utils/rewrite";
import { usageLimitFromResponse } from "./utils/usage-limit";

// Generation can take longer than metadata calls, especially for long selections.
const GENERATION_TIMEOUT_MS = 90_000;
const DEFAULT_TIMEOUT_MS = 30_000;

// Utility function to redact API keys from strings for safe logging
function redactApiKey(text: string): string {
  // Redact API keys in Bearer tokens and tc_ prefixed keys
  return text
    .replace(/Bearer\s+[^\s"]+/gi, "Bearer ***REDACTED***")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "***REDACTED***")
    .replace(/tc_[a-zA-Z0-9_]+/gi, "tc_***REDACTED***")
    .replace(/"apiKey":\s*"[^"]*"/gi, '"apiKey": "***REDACTED***"');
}

class ToneCloneAPI {
  private get baseUrl(): string {
    const preferences = getPreferenceValues<Preferences>();

    // Validate and set API URL - default to production API
    return normalizeBaseUrl(preferences.apiUrl);
  }

  private async getApiKey(): Promise<string> {
    return authorize();
  }

  // Kept for existing callers; credentials are no longer cached by this API object.
  clearApiKeyCache(): void {}

  private async makeRequest<T>(
    endpoint: string,
    options: RequestInit = {},
    timeoutMs: number = DEFAULT_TIMEOUT_MS,
  ): Promise<T> {
    const baseUrl = this.baseUrl;
    const apiKey = await this.getApiKey();
    if (
      baseUrl !== this.baseUrl ||
      (baseUrl !== "https://api.toneclone.ai" && getPreferenceValues<Preferences>().apiKey?.trim() !== apiKey)
    )
      throw new Error("Connection changed. Please retry.");

    // Add client tracking query parameters
    const clientInfo = getClientInfo(baseUrl, environment.entryPointType === "tool" ? "raycast-ai" : "raycast");
    const clientParams = new URLSearchParams({
      client: clientInfo.name,
      client_version: clientInfo.version,
      client_channel: clientInfo.channel,
      client_env: clientInfo.env,
    });

    // Append client params to endpoint
    const separator = endpoint.includes("?") ? "&" : "?";
    const url = `${baseUrl}${endpoint}${separator}${clientParams.toString()}`;

    const headers: HeadersInit = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...options.headers,
    };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      const response = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
        redirect: "error",
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        if (response.status === 401) {
          await rejectCredential(apiKey);
          throw new Error("ToneClone authentication expired or was rejected. Sign in again, or check your API key.");
        }
        let errorData: APIError;
        try {
          errorData = (await response.json()) as APIError;
        } catch {
          errorData = { error: `HTTP ${response.status}: ${response.statusText}` };
        }
        const usageLimit = usageLimitFromResponse(response.status, errorData);
        if (usageLimit) throw usageLimit;
        throw new Error(errorData.error || errorData.message || "API request failed");
      }

      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof Error) {
        // Ensure any error messages don't contain API keys
        const safeMessage = redactApiKey(error.message);
        if (safeMessage !== error.message) {
          throw new Error(safeMessage);
        }
        throw error;
      }
      throw new Error("Network error occurred");
    }
  }

  async getPersonas(): Promise<Persona[]> {
    return this.makeRequest<Persona[]>("/personas");
  }

  async getBuiltInPersonas(): Promise<Persona[]> {
    return this.makeRequest<Persona[]>("/personas/builtin");
  }

  async getKnowledgeCards(): Promise<KnowledgeCard[]> {
    return this.makeRequest<KnowledgeCard[]>("/knowledge");
  }

  async getPersonaKnowledgeCards(personaId: string): Promise<KnowledgeCard[]> {
    const knowledgeCards = await this.makeRequest<KnowledgeCard[]>(`/personas/${personaId}/knowledge`);
    // Filter to only enabled knowledge cards
    return knowledgeCards; // ? knowledgeCards.filter(knowledgeCard => knowledgeCard.isEnabled) : [];
  }

  async createKnowledgeCard(name: string, instructions: string): Promise<KnowledgeCard> {
    return this.makeRequest<KnowledgeCard>("/knowledge", {
      method: "POST",
      body: JSON.stringify({ name, instructions }),
    });
  }

  async updateKnowledgeCard(knowledgeCardId: string, name: string, instructions: string): Promise<KnowledgeCard> {
    return this.makeRequest<KnowledgeCard>(`/knowledge/${knowledgeCardId}`, {
      method: "PUT",
      body: JSON.stringify({ name, instructions }),
    });
  }

  async deleteKnowledgeCard(knowledgeCardId: string): Promise<{ message: string }> {
    return this.makeRequest<{ message: string }>(`/knowledge/${knowledgeCardId}`, {
      method: "DELETE",
    });
  }

  async getQueryPresets(parentUrl?: string): Promise<QueryPreset[]> {
    const url = parentUrl ? `/query/presets?parentURL=${encodeURIComponent(parentUrl)}` : "/query/presets";
    return this.makeRequest<QueryPreset[]>(url);
  }

  async createQueryPreset(preset: Omit<QueryPreset, "presetId">): Promise<QueryPreset> {
    return this.makeRequest<QueryPreset>("/query/presets", {
      method: "POST",
      body: JSON.stringify(preset),
    });
  }

  async updateQueryPreset(presetId: string, preset: Omit<QueryPreset, "presetId">): Promise<QueryPreset> {
    return this.makeRequest<QueryPreset>(`/query/presets/${presetId}`, {
      method: "PUT",
      body: JSON.stringify(preset),
    });
  }

  async deleteQueryPreset(presetId: string): Promise<{ message: string }> {
    return this.makeRequest<{ message: string }>(`/query/presets/${presetId}`, {
      method: "DELETE",
    });
  }

  async generateText(request: QueryRequest): Promise<QueryResponse> {
    // Set streaming to false for Raycast integration
    const requestWithStreaming = {
      ...request,
      streaming: false,
    };

    return this.makeRequest<QueryResponse>(
      "/query",
      {
        method: "POST",
        body: JSON.stringify(requestWithStreaming),
      },
      GENERATION_TIMEOUT_MS,
    );
  }

  // Rewrite existing text in a persona's voice. Same request shape the ToneClone MCP server uses.
  async rewriteText(request: RewriteRequest): Promise<QueryResponse> {
    const { personaId, text, instructions, knowledgeCardIds } = request;
    if (!text.trim()) throw new Error("Provide text to rewrite");
    return this.makeRequest<QueryResponse>(
      "/query",
      {
        method: "POST",
        body: JSON.stringify({
          personaId,
          prompt: instructions?.trim()
            ? `${DEFAULT_REWRITE_INSTRUCTIONS}\n\nUser instructions: ${instructions.trim()}`
            : DEFAULT_REWRITE_INSTRUCTIONS,
          document: text,
          // The backend replaces selection inside document. Leave boundary whitespace outside it.
          selection: text.trim(),
          context: "",
          ...(knowledgeCardIds && knowledgeCardIds.length > 0 ? { knowledgeCardIds } : {}),
          streaming: false,
        }),
      },
      GENERATION_TIMEOUT_MS,
    );
  }

  // StyleGuard-only cleanup: strips AI tells without regenerating. Available on free plans.
  async humanizeText(request: HumanizeRequest): Promise<QueryResponse> {
    return this.makeRequest<QueryResponse>(
      "/query/humanize",
      {
        method: "POST",
        body: JSON.stringify({ text: request.text, personaId: request.personaId ?? "", streaming: false }),
      },
      GENERATION_TIMEOUT_MS,
    );
  }

  async uploadText(request: TextUploadRequest): Promise<FileUploadResponse> {
    return this.makeRequest<FileUploadResponse>("/files/text", {
      method: "POST",
      body: JSON.stringify(request),
    });
  }

  async uploadFile(file: File): Promise<FileUploadResponse> {
    const baseUrl = this.baseUrl;
    const apiKey = await this.getApiKey();
    if (
      baseUrl !== this.baseUrl ||
      (baseUrl !== "https://api.toneclone.ai" && getPreferenceValues<Preferences>().apiKey?.trim() !== apiKey)
    )
      throw new Error("Connection changed. Please retry.");
    const formData = new FormData();
    formData.append("file", file);
    formData.append("source", FILE_SOURCE_RAYCAST);

    // Use direct fetch for file upload to avoid Content-Type issues
    const url = `${baseUrl}/files`;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000); // 60 second timeout for file uploads

      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          // Don't set Content-Type for FormData, let fetch set it with boundary
        },
        body: formData,
        signal: controller.signal,
        redirect: "error",
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        if (response.status === 401) {
          await rejectCredential(apiKey);
          throw new Error("ToneClone authentication expired or was rejected. Sign in again, or check your API key.");
        }
        let errorData: APIError;
        try {
          errorData = (await response.json()) as APIError;
        } catch {
          errorData = { error: `HTTP ${response.status}: ${response.statusText}` };
        }
        throw new Error(errorData.error || errorData.message || "File upload failed");
      }

      return (await response.json()) as FileUploadResponse;
    } catch (error) {
      if (error instanceof Error) {
        // Ensure any error messages don't contain API keys
        const safeMessage = redactApiKey(error.message);
        if (safeMessage !== error.message) {
          throw new Error(safeMessage);
        }
        throw error;
      }
      throw new Error("Network error occurred during file upload");
    }
  }

  async associateFilesWithPersona(personaId: string, request: AssociateFilesRequest): Promise<{ message: string }> {
    return this.makeRequest<{ message: string }>(`/personas/${personaId}/files`, {
      method: "POST",
      body: JSON.stringify(request),
    });
  }
}

// Create a singleton instance
export const api = new ToneCloneAPI();

// Export utility function for safe logging
export { redactApiKey };
