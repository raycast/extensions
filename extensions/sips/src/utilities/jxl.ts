/**
 * @file utilities/jxl.ts
 *
 * @summary Utilities for working with JPEG XL (JXL) images.
 */

import { execFileSync } from "child_process";
import { existsSync, realpathSync } from "fs";

import { LocalStorage, Toast, confirmAlert, showToast } from "@raycast/api";

import { showErrorToast } from "./utils";

export const losslessJxlEncArgs = ["-d", "0"];

const HOMEBREW_BIN_DIRS = ["/opt/homebrew/bin", "/usr/local/bin"];

function resolveBinary(name: string): string | null {
  for (const dir of HOMEBREW_BIN_DIRS) {
    const candidate = `${dir}/${name}`;
    if (existsSync(candidate)) {
      return realpathSync(candidate);
    }
  }
  try {
    const resolved = execFileSync("/bin/zsh", ["-lc", `command -v ${name}`], { encoding: "utf8" }).trim();
    if (resolved && existsSync(resolved)) {
      return realpathSync(resolved);
    }
  } catch {
    // Binary not found on PATH
  }
  return null;
}

/**
 * Attempts to install the JPEG XL encoder/decoder using Homebrew.
 *
 * @returns A promise that resolves to true when jpeg-xl is installed.
 */
async function installJXLEnc(): Promise<boolean> {
  const brewPath = resolveBinary("brew");

  if (!brewPath) {
    await showToast({
      title: "Homebrew is required to install the JPEG XL encoder.",
      message:
        "Please install Homebrew and try again. Visit https://brew.sh for more information. Once Homebrew is installed, run `brew install jpeg-xl` to install the JPEG XL tools manually (Otherwise, this command will be run automatically).",
      style: Toast.Style.Failure,
    });
    return false;
  }

  if (
    await confirmAlert({
      title: "Install JPEG XL Encoder",
      message:
        "The jpeg-xl Homebrew formula is required to convert images to/from JXL format. Would you like to install it now?",
      primaryAction: {
        title: "Install",
      },
    })
  ) {
    const toast = await showToast({
      title: "Installing JPEG XL Encoder...",
      style: Toast.Style.Animated,
    });
    try {
      execFileSync(brewPath, ["install", "--quiet", "jpeg-xl"], {
        env: {
          ...process.env,
          PATH: `${HOMEBREW_BIN_DIRS.join(":")}:${process.env.PATH ?? ""}`,
        },
      });

      if (!(await verifyInstall())) {
        throw new Error("The cjxl/djxl binaries have not been added to the user's $PATH");
      }

      toast.title = "JPEG XL Encoder installed successfully!";
      toast.style = Toast.Style.Success;
      return true;
    } catch (error) {
      console.error(error);
      showErrorToast(
        "Failed to install JPEG XL Encoder.",
        error as Error,
        toast,
        "If you previously attempted to install jpeg-xl, please run `brew doctor` followed by `brew cleanup` and try again.",
      );
    }
  }
  await showToast({
    title: "JPEG XL Encoder not installed.",
    style: Toast.Style.Failure,
  });
  return false;
}

async function verifyInstall(): Promise<boolean> {
  const MAX_VERIFICATION_ATTEMPTS = 7;
  const ATTEMPT_DELAY_DURATION = 1000;

  for (let attempts = 0; attempts < MAX_VERIFICATION_ATTEMPTS; attempts++) {
    if (resolveBinary("cjxl") && resolveBinary("djxl")) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, ATTEMPT_DELAY_DURATION));
  }
  return false;
}

/**
 * Gets the paths to the JPEG XL encoder (cjxl) and decoder (djxl).
 *
 * @returns A promise resolving to an object containing the encoder and decoder paths.
 */
export async function getJXLEncPaths(allowInstall = true): Promise<{ encoderPath: string; decoderPath: string }> {
  let encoderPath = await LocalStorage.getItem<string>("jxlEncoderPath");
  let decoderPath = await LocalStorage.getItem<string>("jxlDecoderPath");

  if (!encoderPath || !decoderPath || !existsSync(encoderPath) || !existsSync(decoderPath)) {
    const resolvedEncoder = resolveBinary("cjxl");
    const resolvedDecoder = resolveBinary("djxl");

    if (resolvedEncoder && resolvedDecoder) {
      encoderPath = resolvedEncoder;
      decoderPath = resolvedDecoder;
      await LocalStorage.setItem("jxlEncoderPath", encoderPath);
      await LocalStorage.setItem("jxlDecoderPath", decoderPath);
    } else if (allowInstall && (await installJXLEnc())) {
      return await getJXLEncPaths(false);
    } else {
      const error = new Error("JPEG XL encoder and decoder paths could not be resolved.");
      showErrorToast(
        "JPEG XL Encoder not found.",
        error,
        undefined,
        "Please install the jpeg-xl Homebrew formula manually and try again.",
      );
      throw error;
    }
  }

  return {
    encoderPath,
    decoderPath,
  };
}
