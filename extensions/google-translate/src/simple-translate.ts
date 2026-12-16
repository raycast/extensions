import { translate } from "../vendor/@iamtraction-translate/src";
import * as googleTTS from "google-tts-api";
import { randomUUID } from "crypto";
import * as os from "os";
import * as path from "path";
import * as https from "https";
import * as child_process from "child_process";
import { existsSync, writeFileSync, unlinkSync } from "fs";
import { LanguageCode } from "./languages";
import { LanguageCodeSet } from "./types";

export const AUTO_DETECT = "auto";

export type SimpleTranslateResult = {
  originalText: string;
  translatedText: string;
  pronunciationText?: string;
  langFrom: LanguageCode;
  langTo: LanguageCode;
  proxy?: string;
};

export class TranslateError extends Error {}

const extractPronounceTextFromRaw = (raw: unknown) => {
  if (!Array.isArray(raw) || !Array.isArray(raw[0]) || !Array.isArray(raw[0][1])) {
    return undefined;
  }

  // Target romanization is at [2]. Source pronunciation is at [3] when the
  // target script does not need a separate romanization.
  const pronunciation = raw[0][1][2] || raw[0][1][3];
  return typeof pronunciation === "string" ? pronunciation : undefined;
};

function isSameLanguage(lang1: string, lang2: string): boolean {
  if (!lang1 || !lang2) return false;
  const l1 = lang1.toLowerCase();
  const l2 = lang2.toLowerCase();
  if (l1 === l2) return true;
  return l1.split("-")[0] === l2.split("-")[0];
}

export async function simpleTranslate(text: string, options: LanguageCodeSet): Promise<SimpleTranslateResult> {
  try {
    if (!text) {
      return {
        originalText: text,
        translatedText: "",
        pronunciationText: "",
        langFrom: options.langFrom,
        langTo: options.langTo[0],
      };
    }

    let targetLang = options.langTo[0];

    if (options.langFrom !== AUTO_DETECT && isSameLanguage(options.langFrom, targetLang) && options.langTo.length > 1) {
      targetLang = options.langTo[1];
    }

    let translated = await translate(text, {
      from: options.langFrom,
      to: targetLang,
      raw: true,
      proxy: options.proxy,
    });

    let detectedLangFrom = translated?.from?.language?.iso as LanguageCode;

    if (options.langFrom === AUTO_DETECT && isSameLanguage(detectedLangFrom, targetLang) && options.langTo.length > 1) {
      targetLang = options.langTo[1];
      translated = await translate(text, {
        from: detectedLangFrom,
        to: targetLang,
        raw: true,
        proxy: options.proxy,
      });
      detectedLangFrom = translated?.from?.language?.iso as LanguageCode;
    }

    return {
      originalText: text,
      translatedText: translated.text,
      pronunciationText: extractPronounceTextFromRaw(translated?.raw),
      langFrom: detectedLangFrom,
      langTo: targetLang,
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === "TooManyRequestsError") {
        const error = new TranslateError();
        error.name = "Too many requests";
        error.message = "please try again later";
        throw error;
      }

      const error = new TranslateError();
      error.name = err.name;
      error.message = err.message;
      throw error;
    }

    throw err;
  }
}

export async function multiTranslate(text: string, options: LanguageCodeSet): Promise<SimpleTranslateResult[]> {
  if (!text) {
    return [];
  }

  const results = await Promise.all(
    options.langTo.map((langTo) =>
      simpleTranslate(text, {
        langFrom: options.langFrom,
        langTo: [langTo],
        proxy: options.proxy,
      }),
    ),
  );

  const validResults = results.filter(Boolean) as SimpleTranslateResult[];

  // By default, preserve the user-configured target language order (results are
  // already returned in `options.langTo` order). Only when the user opts in via
  // the "Prioritize cross-language translations" preference do we move
  // same-language results (e.g. English -> English) to the bottom.
  if (options.prioritizeCrossLanguage) {
    validResults.sort((a, b) => {
      const aIsSame = isSameLanguage(a.langFrom, a.langTo);
      const bIsSame = isSameLanguage(b.langFrom, b.langTo);
      if (aIsSame && !bIsSame) return 1;
      if (!aIsSame && bIsSame) return -1;
      return 0;
    });
  }

  return validResults;
}

export async function doubleWayTranslate(text: string, options: LanguageCodeSet) {
  if (!text) {
    return [];
  }

  if (options.langFrom === AUTO_DETECT) {
    const translated1 = await simpleTranslate(text, {
      langFrom: options.langFrom,
      langTo: options.langTo,
      proxy: options.proxy,
    });

    if (translated1?.langFrom) {
      const translated2 = await simpleTranslate(translated1.translatedText, {
        langFrom: translated1.langTo,
        langTo: [translated1.langFrom],
        proxy: options.proxy,
      });

      return [translated1, translated2];
    }

    return [];
  } else {
    let targetLang = options.langTo[0];
    if (isSameLanguage(options.langFrom, targetLang) && options.langTo.length > 1) {
      targetLang = options.langTo[1];
    }
    return await Promise.all([
      simpleTranslate(text, {
        langFrom: options.langFrom,
        langTo: [targetLang],
        proxy: options.proxy,
      }),
      simpleTranslate(text, {
        langFrom: targetLang,
        langTo: [options.langFrom],
        proxy: options.proxy,
      }),
    ]);
  }
}

const WINDOWS_AUDIO_PLAYER_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  "$path = $env:RAYCAST_TTS_AUDIO_PATH",
  "try {",
  "  Add-Type -TypeDefinition @'",
  "using System;",
  "using System.Runtime.InteropServices;",
  "using System.Text;",
  "public static class RaycastMciAudio {",
  '  [DllImport("winmm.dll", CharSet = CharSet.Unicode)]',
  "  public static extern int mciSendString(string command, StringBuilder buffer, int bufferSize, IntPtr hwndCallback);",
  "}",
  "'@",
  "  $alias = 'raycast_tts'",
  '  $rc = [RaycastMciAudio]::mciSendString("open `"$path`" type mpegvideo alias $alias", $null, 0, [IntPtr]::Zero)',
  '  if ($rc -ne 0) { throw "MCI open failed with code $rc" }',
  "  try {",
  '    $rc = [RaycastMciAudio]::mciSendString("play $alias wait", $null, 0, [IntPtr]::Zero)',
  '    if ($rc -ne 0) { throw "MCI play failed with code $rc" }',
  "  } finally {",
  '    [void][RaycastMciAudio]::mciSendString("close $alias", $null, 0, [IntPtr]::Zero)',
  "  }",
  "} catch {",
  "  [Console]::Error.WriteLine($_.Exception.Message)",
  "  exit 1",
  "}",
].join("\r\n");

const WINDOWS_AUDIO_PLAYER_ENCODED = Buffer.from(WINDOWS_AUDIO_PLAYER_SCRIPT, "utf16le").toString("base64");

let activePlaybackId = 0;
let activePlayerProcess: child_process.ChildProcess | undefined;

function stopActivePlayback() {
  if (activePlayerProcess) {
    const proc = activePlayerProcess;
    activePlayerProcess = undefined;
    proc.kill();
  }
}

function removeTempFile(filePath: string) {
  try {
    if (existsSync(filePath)) {
      unlinkSync(filePath);
    }
  } catch (error) {
    console.error("Error removing temporary audio file:", error);
  }
}

function downloadAudio(audioUrl: string, requestOptions: https.RequestOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const request = https.get(audioUrl, requestOptions, (response) => {
      response.on("error", reject);

      const statusCode = response.statusCode ?? 0;
      if (statusCode < 200 || statusCode >= 300) {
        response.resume();
        reject(new Error(`Failed to download audio (HTTP ${statusCode})`));
        return;
      }

      const chunks: Uint8Array[] = [];
      response.on("data", (chunk: Uint8Array) => {
        chunks.push(chunk);
      });
      response.on("end", () => {
        const audioData = Buffer.concat(chunks);
        if (audioData.length === 0) {
          reject(new Error("Received empty audio response"));
          return;
        }
        resolve(audioData);
      });
    });

    request.on("error", reject);
  });
}

function spawnAudioPlayer(filePath: string): child_process.ChildProcess {
  if (process.platform === "win32") {
    return child_process.spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", WINDOWS_AUDIO_PLAYER_ENCODED],
      {
        windowsHide: true,
        env: { ...process.env, RAYCAST_TTS_AUDIO_PATH: filePath },
      },
    );
  }

  if (process.platform === "darwin") {
    return child_process.spawn("afplay", [filePath]);
  }

  throw new Error(`Text-to-speech playback is not supported on ${process.platform}`);
}

function playAudioFile(filePath: string, playbackId: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let playerProcess: child_process.ChildProcess;
    try {
      playerProcess = spawnAudioPlayer(filePath);
    } catch (error) {
      reject(error);
      return;
    }

    activePlayerProcess = playerProcess;
    let settled = false;
    let stderr = "";

    playerProcess.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    const clearActive = () => {
      if (activePlayerProcess === playerProcess) {
        activePlayerProcess = undefined;
      }
    };

    playerProcess.on("error", (error) => {
      clearActive();
      if (settled) return;
      settled = true;
      if (playbackId !== activePlaybackId) {
        resolve();
        return;
      }
      reject(error);
    });

    playerProcess.on("close", (code, signal) => {
      clearActive();
      if (settled) return;
      settled = true;

      if (playbackId !== activePlaybackId) {
        resolve();
        return;
      }

      if (code === 0) {
        resolve();
        return;
      }

      const detail = stderr.trim();
      reject(
        new Error(detail || `Audio player exited with ${signal ? `signal ${signal}` : `code ${code ?? "unknown"}`}`),
      );
    });
  });
}

export async function playTTS(text: string, langTo: string, proxy?: string): Promise<void> {
  if (!text.trim()) {
    return;
  }

  const audioUrl = googleTTS.getAudioUrl(text, {
    lang: langTo,
    slow: false,
    host: "https://translate.google.com",
  });

  const playbackId = ++activePlaybackId;
  stopActivePlayback();

  // https-proxy-agent (via agent-base) is imported lazily and only when a proxy is
  // set, so the common path never pulls it in.
  const requestOptions: https.RequestOptions = {};

  if (proxy) {
    try {
      const { HttpsProxyAgent } = await import("https-proxy-agent");
      requestOptions.agent = new HttpsProxyAgent(proxy);
    } catch (e) {
      console.error(`Error creating proxy agent for ${proxy}:`, e);
    }
  }

  if (playbackId !== activePlaybackId) {
    return;
  }

  let audioData: Buffer;
  try {
    audioData = await downloadAudio(audioUrl, requestOptions);
  } catch (error) {
    if (playbackId !== activePlaybackId) {
      return;
    }
    throw error;
  }

  if (playbackId !== activePlaybackId) {
    return;
  }

  const tempFilePath = path.join(os.tmpdir(), `raycast-google-translate-${randomUUID()}.mp3`);
  writeFileSync(tempFilePath, audioData);

  try {
    await playAudioFile(tempFilePath, playbackId);
  } finally {
    removeTempFile(tempFilePath);
  }
}
