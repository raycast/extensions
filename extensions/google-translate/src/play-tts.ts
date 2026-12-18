import { execFile } from "child_process";
import { randomUUID } from "crypto";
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

async function playAudio(filePath: string) {
  if (process.platform === "win32") {
    await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", windowsPlayer], {
      windowsHide: true,
      env: { ...process.env, RAYCAST_TTS_AUDIO_PATH: filePath },
    });
  } else {
    await run("afplay", [filePath]);
  }
}

export async function playTTS(text: string, langTo: string, proxy?: string) {
  if (!text.trim()) return;

  const audioUrl = googleTTS.getAudioUrl(text, {
    lang: langTo,
    slow: false,
    host: "https://translate.google.com",
  });
  const requestOptions: https.RequestOptions = {};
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

  const filePath = join(tmpdir(), `translation-${randomUUID()}.mp3`);
  try {
    await pipeline(response, createWriteStream(filePath));
    await playAudio(filePath);
  } finally {
    await rm(filePath, { force: true });
  }
}
