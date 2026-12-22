import { execFile } from "child_process";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

export function playSpeech(text: string, speechUrl?: string): void {
  if (speechUrl) {
    try {
      const url = new URL(speechUrl);
      if (!["http:", "https:"].includes(url.protocol)) {
        return;
      }
    } catch {
      return;
    }
    void playRemoteSpeech(speechUrl);
  } else {
    execFile("say", [text], { timeout: 30_000 }, (error) => {
      if (error) {
        console.error("Failed to speak text:", error.message);
      }
    });
  }
}

async function playRemoteSpeech(speechUrl: string): Promise<void> {
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), "polidict-speech-"));
    const file = join(directory, "speech.mp3");
    await run("curl", ["-sL", speechUrl, "-o", file]);
    await run("afplay", [file]);
  } catch (error) {
    console.error("Failed to play speech audio:", error instanceof Error ? error.message : error);
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}

function run(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: 30_000 }, (error) => (error ? reject(error) : resolve()));
  });
}
