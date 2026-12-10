import { getApplications, getPreferenceValues, open, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { PetalModel, PetalModelCatalogEntry } from "./types";

const execFileAsync = promisify(execFile);

const DEFAULT_HISTORY_DIR = "~/Documents/petal/history";
const DEFAULT_MODELS_DIR = "~/Documents/petal/models";

export const PETAL_BUNDLE_ID = "com.optimalapps.petal";
export const PETAL_DEFAULTS_DOMAIN = "com.optimalapps.petal";

export const DEFAULT_MODEL_ID = "parakeet-tdt-ctc-110m";
export const UNAVAILABLE_MODEL_PROVIDER = "No longer available";

export const PETAL_MODELS: PetalModel[] = [
  {
    id: "apple-speech",
    name: "Apple Speech",
    summary: "Uses Apple's on-device Speech framework. No model download required.",
    provider: "Apple Speech",
    icon: "model-swift.png",
    isDownloaded: true,
  },
  {
    id: "cohere-transcribe-2.0-nano",
    name: "Cohere Transcribe 2.0 Nano",
    summary: "Ultra-fast 14-language dictation with automatic language detection on hand-written Metal 4 kernels.",
    provider: "Cohere",
    icon: "model-cohere.png",
    size: "~845 MB",
    recommended: true,
  },
  {
    id: "cohere-transcribe",
    name: "Cohere Transcribe 2B",
    summary: "High-accuracy multilingual dictation in 14 languages, running on Apple's Neural Engine.",
    provider: "Cohere",
    icon: "model-cohere.png",
    size: "~2.2 GB",
    recommended: true,
  },
  {
    id: "parakeet-tdt-ctc-110m",
    name: "Parakeet 110M",
    summary: "Ultra-light hybrid TDT-CTC model with a fused encoder for near-instant English dictation.",
    provider: "NVIDIA",
    icon: "model-nvidia.png",
    size: "~455 MB",
    recommended: true,
  },
  {
    id: "qwen3-asr-1.7b-8bit",
    name: "Qwen3 ASR 1.7B",
    summary:
      "The most accurate open model on the Open ASR Leaderboard, with 30 languages and automatic language detection.",
    provider: "MLX Audio",
    icon: "model-qwen.png",
    size: "~2.5 GB",
  },
  {
    id: "oruk-fourier-2b-8bit",
    name: "Oruk Fourier 2B",
    summary: "High-accuracy English speech recognition (noncommercial, CC BY-NC 4.0).",
    provider: "MLX Audio",
    icon: "model-qwen.png",
    size: "~2.5 GB",
  },
  {
    id: "parakeet-unified-en-0.6b",
    name: "Parakeet Unified 0.6B",
    summary: "Live English transcription as you speak, running locally on Apple Silicon.",
    provider: "NVIDIA",
    icon: "model-nvidia.png",
    size: "~625 MB",
    supportsLiveTranscription: true,
  },
  {
    id: "nemotron-unified-en-0.6b",
    name: "Nemotron Unified 0.6B",
    summary:
      "NVIDIA's newest live model. It transcribes as you speak in 25 European languages, with automatic language detection.",
    provider: "NVIDIA",
    icon: "model-nvidia.png",
    size: "~1.2 GB",
    supportsLiveTranscription: true,
  },
  {
    id: "parakeet-tdt-0.6b-v3",
    name: "Parakeet 0.6B V3",
    summary:
      "Fast multilingual transcription in 25 European languages, such as German, French, and Spanish, with automatic language detection.",
    provider: "NVIDIA",
    icon: "model-nvidia.png",
    size: "~485 MB",
  },
  {
    id: "whisper-large-v3-turbo",
    name: "Whisper Large V3 Turbo",
    summary: "OpenAI's speed-optimized Whisper with near-large accuracy across 99 languages.",
    provider: "WhisperKit",
    icon: "model-openai.png",
    size: "~1.1 GB",
  },
  {
    id: "voxtral-realtime-4b-2602-4bit",
    name: "Voxtral Realtime 4B",
    summary: "Mistral's latest streaming transcription model with 13-language support and sub-second delay.",
    provider: "Voxtral Core",
    icon: "model-voxtral.png",
    size: "~3.2 GB",
  },
];

const PROVIDER_ICONS: Record<string, string> = {
  "Apple Speech": "model-swift.png",
  Cohere: "model-cohere.png",
  "Cohere Metal": "model-cohere.png",
  NVIDIA: "model-nvidia.png",
  Nemotron: "model-nvidia.png",
  FluidAudio: "model-nvidia.png",
  "MLX Audio": "model-qwen.png",
  Oruk: "model-qwen.png",
  WhisperKit: "model-openai.png",
  "Voxtral Core": "model-voxtral.png",
};

export function iconForProvider(provider: string) {
  const exact = PROVIDER_ICONS[provider];
  if (exact) return exact;
  const normalized = provider.toLowerCase();
  if (normalized.includes("cohere")) return "model-cohere.png";
  if (normalized.includes("nvidia") || normalized.includes("nemotron") || normalized.includes("fluidaudio")) {
    return "model-nvidia.png";
  }
  if (
    normalized.includes("mlx") ||
    normalized.includes("qwen") ||
    normalized.includes("oruk") ||
    normalized.includes("fourier")
  ) {
    return "model-qwen.png";
  }
  if (normalized.includes("whisper") || normalized.includes("openai")) return "model-openai.png";
  if (normalized.includes("voxtral") || normalized.includes("mistral")) return "model-voxtral.png";
  if (normalized.includes("apple") || normalized.includes("swift")) return "model-swift.png";
  return "petal-icon.png";
}

export function expandHomeDirectory(path: string) {
  if (path.startsWith("~/")) {
    return join(homedir(), path.slice(2));
  }

  if (path === "~") {
    return homedir();
  }

  return path;
}

export function getDirectoryPreferences() {
  const preferences = getPreferenceValues<Preferences>();

  return {
    historyDirectory: expandHomeDirectory(preferences.historyDir || DEFAULT_HISTORY_DIR),
    modelsDirectory: expandHomeDirectory(preferences.modelsDir || DEFAULT_MODELS_DIR),
  };
}

export function getHistoryDirectoryPath() {
  return getDirectoryPreferences().historyDirectory;
}

export function getModelsDirectoryPath() {
  return getDirectoryPreferences().modelsDirectory;
}

export function getHistoryFilePath(historyDirectory = getHistoryDirectoryPath()) {
  return join(historyDirectory, "history.json");
}

export function modelIconForModelID(modelID: string) {
  const known = PETAL_MODELS.find((model) => model.id === modelID)?.icon;
  if (known) return known;
  const id = modelID.toLowerCase();
  if (id.includes("cohere")) return "model-cohere.png";
  if (id.includes("parakeet") || id.includes("nemotron") || id.includes("fluidaudio")) return "model-nvidia.png";
  if (id.includes("qwen") || id.includes("oruk") || id.includes("fourier")) return "model-qwen.png";
  if (id.includes("whisper")) return "model-openai.png";
  if (id.includes("voxtral") || id.includes("mini-3b")) return "model-voxtral.png";
  if (id.includes("apple")) return "model-swift.png";
  return "petal-icon.png";
}

export const MODEL_CATALOG_PATH = join(homedir(), "Documents", "petal", "model-catalog.json");

export function getModelCatalogPaths(modelsDirectory?: string): string[] {
  const candidates: string[] = [];
  const resolvedModelsDir = modelsDirectory ?? tryGetModelsDirectoryPath();
  if (resolvedModelsDir) {
    candidates.push(join(dirname(resolvedModelsDir), "model-catalog.json"));
  }
  if (!candidates.includes(MODEL_CATALOG_PATH)) {
    candidates.push(MODEL_CATALOG_PATH);
  }
  return candidates;
}

function tryGetModelsDirectoryPath(): string | null {
  try {
    return getModelsDirectoryPath();
  } catch {
    return null;
  }
}

function readCatalogFile(catalogPath: string): PetalModel[] | null {
  if (!existsSync(catalogPath)) return null;
  try {
    const entries: unknown = JSON.parse(readFileSync(catalogPath, "utf8"));
    if (!Array.isArray(entries)) return null;
    const models = entries.filter(isCatalogEntry).map((entry) => {
      const providerIcon = iconForProvider(entry.provider);
      return {
        id: entry.id,
        name: entry.name,
        summary: entry.summary,
        provider: entry.provider,
        icon: providerIcon !== "petal-icon.png" ? providerIcon : modelIconForModelID(entry.id),
        size: entry.size ?? undefined,
        recommended: entry.isRecommended ?? false,
        isDownloaded: entry.isDownloaded,
        supportsLiveTranscription: entry.supportsLiveTranscription ?? false,
      };
    });
    return models.length > 0 ? models : null;
  } catch {
    return null;
  }
}

export function loadPetalModels(catalogPath?: string): PetalModel[] {
  const candidates = catalogPath ? [catalogPath] : getModelCatalogPaths();
  for (const candidate of candidates) {
    const models = readCatalogFile(candidate);
    if (models) return models;
  }
  return PETAL_MODELS;
}

export function isUnavailableModel(model: PetalModel): boolean {
  return Boolean(model.unavailable) || model.provider === UNAVAILABLE_MODEL_PROVIDER;
}

export function includingSelectedModel(models: PetalModel[], selectedModelID: string): PetalModel[] {
  if (models.some((model) => model.id === selectedModelID)) return models;
  const missing: PetalModel = {
    id: selectedModelID,
    name: selectedModelID,
    summary: "Petal no longer offers this model. Choose another model to keep dictating.",
    provider: UNAVAILABLE_MODEL_PROVIDER,
    icon: modelIconForModelID(selectedModelID),
    unavailable: true,
  };
  return [missing, ...models];
}

function isCatalogEntry(value: unknown): value is PetalModelCatalogEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return ["id", "name", "summary", "provider"].every((key) => typeof entry[key] === "string");
}

export async function isPetalInstalled() {
  const applications = await getApplications();
  return applications.some(({ bundleId }) => bundleId === PETAL_BUNDLE_ID);
}

export async function checkPetalInstallation() {
  const isInstalled = await isPetalInstalled();
  if (!isInstalled) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Petal is not installed",
      message: "Install from github.com/Aayush9029/petal",
      primaryAction: {
        title: "Open GitHub",
        onAction: async (toast) => {
          await open("https://github.com/Aayush9029/petal/releases/latest");
          await toast.hide();
        },
      },
    });
  }
  return isInstalled;
}

export async function openPetalDeepLink(command: "start" | "stop" | "setup" | "toggle") {
  await open(`petal://${command}`, PETAL_BUNDLE_ID);
}

export function resolveHistoryPath(relativePath?: string | null, historyDirectory = getHistoryDirectoryPath()) {
  if (!relativePath) return null;
  const base = resolve(historyDirectory);
  const candidate = resolve(base, relativePath);
  if (candidate === base || candidate.startsWith(`${base}${sep}`)) {
    return candidate;
  }
  return null;
}

export async function readDefaultString(key: string) {
  try {
    const { stdout } = await execFileAsync("defaults", ["read", PETAL_DEFAULTS_DOMAIN, key], { encoding: "utf8" });
    return stdout.trim();
  } catch {
    return "";
  }
}

export async function writeDefaultString(key: string, value: string) {
  await execFileAsync("defaults", ["write", PETAL_DEFAULTS_DOMAIN, key, value], { encoding: "utf8" });
}
