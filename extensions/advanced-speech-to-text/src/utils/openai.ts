import { getPreferenceValues } from "@raycast/api";
import { createReadStream } from "fs";
import OpenAI from "openai";
import { DetailedTranscriptionResult, ErrorTypes } from "../types";
import { handleOpenAIError } from "./errors";

export async function transcribeAudioDetailed(filePath: string): Promise<DetailedTranscriptionResult> {
  const preferences = getPreferenceValues<Preferences>();

  if (!preferences.openaiApiKey?.trim()) {
    throw new Error(ErrorTypes.API_KEY_MISSING);
  }

  const openai = new OpenAI({
    apiKey: preferences.openaiApiKey.trim(),
  });

  let audioFile: ReturnType<typeof createReadStream> | undefined;

  try {
    audioFile = createReadStream(filePath);

    const transcription = await createTranscription(openai, audioFile, preferences);

    if (typeof transcription === "string") {
      return {
        text: transcription.trim(),
        format: "text",
      };
    }

    throw new Error("Unexpected response format from OpenAI");
  } catch (error) {
    console.error("OpenAI transcription error:", error);
    return handleOpenAIError(error);
  } finally {
    if (audioFile) {
      audioFile.destroy();
    }
  }
}

export async function transcribeAudio(filePath: string): Promise<string> {
  const result = await transcribeAudioDetailed(filePath);
  return result.text;
}

function createTranscription(openai: OpenAI, audioFile: ReturnType<typeof createReadStream>, preferences: Preferences) {
  const parsedTemperature = Number.parseFloat(String(preferences.temperature ?? "0"));
  const rawTemperature = Number.isFinite(parsedTemperature) ? parsedTemperature : 0;
  const temperature = Math.max(0, Math.min(1, rawTemperature));

  return openai.audio.transcriptions.create({
    file: audioFile,
    model: preferences.model || "whisper-1",
    language: !preferences.language || preferences.language === "auto" ? undefined : preferences.language,
    prompt: preferences.prompt?.trim() || undefined,
    response_format: "text",
    temperature,
  });
}
