import { execFile } from "child_process";
import { createWriteStream } from "fs";
import { rm } from "fs/promises";
import * as googleTTS from "google-tts-api";
import type { IncomingMessage } from "http";
import * as https from "https";
import { tmpdir } from "os";
import { join } from "path";
import { pipeline } from "stream/promises";
import { promisify } from "util";

const run = promisify(execFile);
const filePath = join(tmpdir(), `raycast-google-translate-${process.pid}.mp3`);
let activeRequest: AbortController | undefined;
let playback = Promise.resolve();

const windowsPlayer = `
  $ErrorActionPreference = 'Stop'
  Add-Type -AssemblyName PresentationCore
  $player = New-Object System.Windows.Media.MediaPlayer
  try {
    $player.Open([uri]$env:RAYCAST_TTS_AUDIO_PATH)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while (-not $player.NaturalDuration.HasTimeSpan) {
      if ($timer.ElapsedMilliseconds -gt 5000) { throw 'Could not open audio file' }
      Start-Sleep -Milliseconds 50
    }
    $player.Play()
    Start-Sleep -Milliseconds ([math]::Ceiling($player.NaturalDuration.TimeSpan.TotalMilliseconds))
  } finally {
    $player.Close()
  }
`;

async function playAudio(signal: AbortSignal) {
  const player =
    process.platform === "win32"
      ? run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", windowsPlayer], {
          windowsHide: true,
          env: { ...process.env, RAYCAST_TTS_AUDIO_PATH: filePath },
        })
      : run("afplay", [filePath]);

  signal.addEventListener("abort", () => player.child.kill(), { once: true });
  await player;
}

export async function playTTS(text: string, langTo: string, proxy?: string) {
  if (!text.trim()) return;

  activeRequest?.abort();
  const controller = new AbortController();
  activeRequest = controller;
  const next = playback.then(() => downloadAndPlay(text, langTo, controller.signal, proxy));
  playback = next.catch(() => undefined);

  try {
    await next;
  } catch (error) {
    if (!controller.signal.aborted) throw error;
  } finally {
    if (activeRequest === controller) activeRequest = undefined;
  }
}

async function downloadAndPlay(text: string, langTo: string, signal: AbortSignal, proxy?: string) {
  if (signal.aborted) return;

  const audioUrl = googleTTS.getAudioUrl(text, {
    lang: langTo,
    slow: false,
    host: "https://translate.google.com",
  });
  const requestOptions: https.RequestOptions = { signal };
  if (proxy) {
    try {
      const { HttpsProxyAgent } = await import("https-proxy-agent");
      requestOptions.agent = new HttpsProxyAgent(proxy);
    } catch (error) {
      console.error("Error creating proxy agent:", error);
    }
  }

  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    https.get(audioUrl, requestOptions, resolve).on("error", reject);
  });
  if (response.statusCode !== 200) {
    response.destroy();
    throw new Error(`Failed to download audio (HTTP ${response.statusCode})`);
  }

  const file = createWriteStream(filePath, { flags: "wx", mode: 0o600 });
  let created = false;
  file.once("open", () => {
    created = true;
  });
  try {
    await pipeline(response, file, { signal });
    if (!signal.aborted) await playAudio(signal);
  } finally {
    if (created) await rm(filePath, { force: true });
  }
}
