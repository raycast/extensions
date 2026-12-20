import { showHUD, closeMainWindow, showToast, Toast, getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { exec, spawn } from "child_process";
import { promisify } from "util";
import { Station } from "../types/station";
import { addToRecentlyPlayed } from "./storage";
import { refreshMenuBar, stopPlayback } from "./playback";

const execAsync = promisify(exec);

async function checkPlayerInstalled(player: string): Promise<boolean> {
  try {
    await execAsync(`which ${player}`);
    return true;
  } catch {
    return false;
  }
}

async function getDirectStreamUrl(plsUrl: string): Promise<string | null> {
  try {
    // Leave room in the widget action for launching Music and refreshing the card.
    const response = await fetch(plsUrl, { signal: AbortSignal.timeout(5_000) });
    const plsContent = await response.text();

    // Parse PLS file to find first stream URL
    const match = plsContent.match(/File1=(.*)/);
    if (match && match[1]) {
      return match[1].trim();
    }
  } catch (error) {
    console.error("Failed to parse PLS file:", error);
  }
  return null;
}

async function spawnPlayer(command: string, args: string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: "ignore" });
    let settled = false;

    child.once("spawn", () => {
      if (settled) return;
      settled = true;
      child.unref();
      resolve();
    });

    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

// Each switch stops the current stream and then starts the new one. Running switches one after
// another keeps two quick plays from both stopping first and then both starting a stream.
let pendingSwitch: Promise<unknown> = Promise.resolve();

function switchStream(command: string, args: string[]): Promise<void> {
  const run = pendingSwitch.then(async () => {
    await stopPlayback();
    await spawnPlayer(command, args);
  });
  pendingSwitch = run.catch(() => undefined);
  return run;
}

async function launchPlayer(
  command: string,
  args: string[],
  station: Station,
  playerName: string,
  toast: Toast,
): Promise<void> {
  // One station at a time: stop whatever headless stream is already playing.
  await switchStream(command, args);
  await addToRecentlyPlayed(station.id);
  toast.style = Toast.Style.Success;
  toast.title = `Playing ${station.title}`;
  toast.message = playerName ? `Opened in ${playerName}` : `Opened ${station.title}`;
  await closeMainWindow();
  await refreshMenuBar();
}

export async function playStation(station: Station): Promise<void> {
  const preferences = getPreferenceValues<Preferences>();

  // Find MP3 stream URL
  const mp3Stream = station.playlists.find((playlist) => playlist.format.toLowerCase() === "mp3");

  if (!mp3Stream) {
    await showHUD(`No MP3 stream available for ${station.title}`);
    return;
  }

  // Show loading toast
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Opening ${station.title}...`,
  });

  try {
    const player = preferences.audioPlayer;

    // If specific player selected, try only that one
    if (player !== "auto") {
      switch (player) {
        case "iina":
          if (await checkPlayerInstalled("iina")) {
            await launchPlayer("iina", [mp3Stream.url], station, "IINA", toast);
            return;
          }
          break;
        case "vlc":
          if (await checkPlayerInstalled("vlc")) {
            await launchPlayer("vlc", [mp3Stream.url, "--intf", "dummy", "--play-and-exit"], station, "VLC", toast);
            return;
          }
          break;
        case "music": {
          const directUrl = await getDirectStreamUrl(mp3Stream.url);
          if (directUrl) {
            await launchPlayer("open", ["-a", "Music", directUrl], station, "Music", toast);
            return;
          }
          break;
        }
        case "browser":
          await launchPlayer("open", [mp3Stream.url], station, "Browser", toast);
          return;
      }

      // If preferred player not available, show error
      toast.hide();
      await showFailureToast(`${player.charAt(0).toUpperCase() + player.slice(1)} is not available`, {
        title: "Player Not Found",
      });
      return;
    }

    // Auto-detect: Try different playback methods

    // Method 1: Try IINA (popular macOS media player)
    if (await checkPlayerInstalled("iina")) {
      await launchPlayer("iina", [mp3Stream.url], station, "IINA", toast);
      return;
    }

    // Method 2: Try VLC
    if (await checkPlayerInstalled("vlc")) {
      await launchPlayer("vlc", [mp3Stream.url, "--intf", "dummy", "--play-and-exit"], station, "VLC", toast);
      return;
    }

    // Method 3: Try to get direct stream URL and use Music.app
    const directUrl = await getDirectStreamUrl(mp3Stream.url);
    if (directUrl) {
      await launchPlayer("open", ["-a", "Music", directUrl], station, "Music", toast);
      return;
    }

    // Method 4: Fallback to default behavior (will likely download)
    await launchPlayer("open", [mp3Stream.url], station, "", toast);
  } catch (error) {
    toast.hide();
    await showFailureToast(error instanceof Error ? error.message : "Unknown error", {
      title: `Failed to play ${station.title}`,
    });
  }
}
