import { tryReadJSONPref } from "./plist";

export interface ModelInfo {
  /** camelCase id as stored in `transcriptionModelID` */
  id: string;
  label: string;
  provider: string;
  /** Whether the model runs locally on-device (no API key, offline) */
  local?: boolean;
  /** Whether the provider requires the user to have configured an API key */
  requiresAPIKey?: boolean;
}

/** Labels for recognized model IDs, including IDs used by older Spokenly builds. */
export const MODEL_REGISTRY: ModelInfo[] = [
  {
    id: "parakeetUltra",
    label: "Parakeet Ultra",
    provider: "NVIDIA / Moondream",
    local: true,
  },
  {
    id: "scribe-v2",
    label: "ElevenLabs Scribe",
    provider: "ElevenLabs",
    local: false,
  },
  { id: "soniox-async", label: "Soniox", provider: "Soniox", local: false },
  {
    id: "soniox-realtime",
    label: "Soniox Realtime",
    provider: "Soniox",
    local: false,
  },
  {
    id: "gpt-transcribe",
    label: "GPT Transcribe",
    provider: "OpenAI",
    local: false,
  },
  {
    id: "mai-transcribe",
    label: "MAI-Transcribe 2",
    provider: "Microsoft",
    local: false,
  },
  { id: "nova-3", label: "Nova-3", provider: "Deepgram", local: false },
  {
    id: "universal-3-5-pro",
    label: "Universal-3.5 Pro",
    provider: "AssemblyAI",
    local: false,
  },
  {
    id: "gemini-3.5-transcribe",
    label: "Gemini 3.5 Transcribe",
    provider: "Google",
    local: false,
  },
  {
    id: "nemotron-3.5-transcribe",
    label: "Nemotron 3.5 Transcribe",
    provider: "NVIDIA",
    local: false,
  },
  // Parakeet (NVIDIA, local)
  {
    id: "parakeetTDT06",
    label: "Parakeet TDT 0.6B",
    provider: "Parakeet",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "parakeetTDT06V2",
    label: "Parakeet TDT 0.6B v2",
    provider: "Parakeet",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "parakeetV2",
    label: "Parakeet v2",
    provider: "Parakeet",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "parakeetV3",
    label: "Parakeet v3",
    provider: "Parakeet",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "parakeetCtc06b",
    label: "Parakeet CTC 0.6B",
    provider: "Parakeet",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "parakeetCtc110m",
    label: "Parakeet CTC 110M",
    provider: "Parakeet",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "parakeetCtcZhCn",
    label: "Parakeet CTC (Chinese)",
    provider: "Parakeet",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "parakeetJa",
    label: "Parakeet (Japanese)",
    provider: "Parakeet",
    local: true,
    requiresAPIKey: false,
  },

  // Whisper distillations (local)
  {
    id: "distilLargeV35",
    label: "Distil Whisper Large v3.5",
    provider: "Whisper",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "distilMediumEn",
    label: "Distil Whisper Medium (EN)",
    provider: "Whisper",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "distilSmallEn",
    label: "Distil Whisper Small (EN)",
    provider: "Whisper",
    local: true,
    requiresAPIKey: false,
  },

  // Whisper Large family (local)
  {
    id: "largeV2",
    label: "Whisper Large v2",
    provider: "Whisper",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "largeV3",
    label: "Whisper Large v3",
    provider: "Whisper",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "largeV3Turbo",
    label: "Whisper Large v3 Turbo",
    provider: "Whisper",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "largeV3TurboQuantized",
    label: "Whisper Large v3 Turbo (Quantized)",
    provider: "Whisper",
    local: true,
    requiresAPIKey: false,
  },

  // Qwen ASR (local)
  {
    id: "qwen3Asr",
    label: "Qwen 3 ASR",
    provider: "Qwen",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "qwen3AsrInt8",
    label: "Qwen 3 ASR (INT8)",
    provider: "Qwen",
    local: true,
    requiresAPIKey: false,
  },

  // Voxtral (local)
  {
    id: "voxtralMini",
    label: "Voxtral Mini",
    provider: "Mistral",
    local: true,
    requiresAPIKey: false,
  },

  // Apple Speech (local, system)
  {
    id: "appleSpeechAnalyzer",
    label: "Apple Speech Analyzer",
    provider: "Apple",
    local: true,
    requiresAPIKey: false,
  },
  {
    id: "appleSpeechTranscriber",
    label: "Apple Speech Transcriber",
    provider: "Apple",
    local: true,
    requiresAPIKey: false,
  },

  // Cloud — OpenAI
  {
    id: "gpt4oMini",
    label: "GPT-4o Mini",
    provider: "OpenAI",
    local: false,
    requiresAPIKey: true,
  },
  {
    id: "gpt4oMiniTranscribe",
    label: "GPT-4o Mini Transcribe",
    provider: "OpenAI",
    local: false,
    requiresAPIKey: true,
  },

  // Cloud — Deepgram
  {
    id: "nova3",
    label: "Deepgram Nova 3",
    provider: "Deepgram",
    local: false,
    requiresAPIKey: true,
  },
  {
    id: "nova3English",
    label: "Deepgram Nova 3 (English)",
    provider: "Deepgram",
    local: false,
    requiresAPIKey: true,
  },
  {
    id: "nova3Medical",
    label: "Deepgram Nova 3 (Medical)",
    provider: "Deepgram",
    local: false,
    requiresAPIKey: true,
  },

  // Cloud — ElevenLabs
  {
    id: "elevenLabsScribe",
    label: "ElevenLabs Scribe",
    provider: "ElevenLabs",
    local: false,
    requiresAPIKey: true,
  },
  {
    id: "elevenLabsStreaming",
    label: "ElevenLabs Streaming",
    provider: "ElevenLabs",
    local: false,
    requiresAPIKey: true,
  },

  // Cloud — Soniox
  {
    id: "sonioxAsync",
    label: "Soniox (Async)",
    provider: "Soniox",
    local: false,
    requiresAPIKey: true,
  },
  {
    id: "sonioxRealtime",
    label: "Soniox (Realtime)",
    provider: "Soniox",
    local: false,
    requiresAPIKey: true,
  },

  // Cloud — Cartesia
  {
    id: "cartesiaInkStreaming",
    label: "Cartesia Ink Streaming",
    provider: "Cartesia",
    local: false,
    requiresAPIKey: true,
  },

  // Cloud — Nemotron
  {
    id: "nemotronStreaming80",
    label: "Nemotron Streaming 80M",
    provider: "NVIDIA",
    local: false,
    requiresAPIKey: true,
  },
  {
    id: "nemotronStreaming160",
    label: "Nemotron Streaming 160M",
    provider: "NVIDIA",
    local: false,
    requiresAPIKey: true,
  },
  {
    id: "nemotronStreaming560",
    label: "Nemotron Streaming 560M",
    provider: "NVIDIA",
    local: false,
    requiresAPIKey: true,
  },
  {
    id: "nemotronStreaming1120",
    label: "Nemotron Streaming 1.1B",
    provider: "NVIDIA",
    local: false,
    requiresAPIKey: true,
  },
];

interface RecentDictationModel {
  modelID: string;
  lastUsedDate?: number;
}

function modelFromUnknownId(id: string): ModelInfo {
  if (!id.startsWith("byok:")) return { id, label: id, provider: "" };
  const provider = id.split(":")[1] || "API model";
  const label =
    provider === "official-openai-api"
      ? "OpenAI API"
      : provider.replaceAll("-", " ");
  return { id, label, provider: "Configured provider", requiresAPIKey: true };
}

export function getRecentModels(currentId: string): ModelInfo[] {
  const recent = tryReadJSONPref<RecentDictationModel[]>(
    "recentDictationModels",
  );
  const ids = new Set([
    currentId,
    ...(Array.isArray(recent) ? recent.map((model) => model?.modelID) : []),
  ]);
  return [...ids]
    .filter((id) => typeof id === "string" && id.length > 0)
    .map((id) => getModel(id) ?? modelFromUnknownId(id));
}

export function getModel(id: string): ModelInfo | undefined {
  return MODEL_REGISTRY.find((model) => model.id === id);
}

export function modelLabel(id: string): string {
  return (getModel(id) ?? modelFromUnknownId(id)).label;
}
