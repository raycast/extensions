import { GpgConfig, runGpg } from "./gpg";

export type EncryptOptions = {
  recipients: string[];
  trustAlways?: boolean;
};

function recipientArgs(recipients: string[]): string[] {
  return recipients.flatMap((fingerprint) => ["--recipient", fingerprint]);
}

export function encryptText(
  config: GpgConfig,
  text: string,
  { recipients, trustAlways }: EncryptOptions,
): Promise<string> {
  return runGpg(
    config,
    [
      "--armor",
      "--output",
      "-",
      ...(trustAlways ? ["--trust-model", "always"] : []),
      "--encrypt",
      ...recipientArgs(recipients),
    ],
    { input: text },
  );
}

export function decryptText(config: GpgConfig, message: string, passphrase?: string): Promise<string> {
  return runGpg(config, ["--output", "-", "--decrypt"], { input: message, passphrase });
}

export function encryptFile(
  config: GpgConfig,
  inputPath: string,
  outputPath: string,
  { recipients, trustAlways }: EncryptOptions,
): Promise<string> {
  return runGpg(
    config,
    [
      "--output",
      outputPath,
      ...(trustAlways ? ["--trust-model", "always"] : []),
      "--encrypt",
      ...recipientArgs(recipients),
      inputPath,
    ],
    { timeoutMs: 120_000 },
  );
}

export function decryptFile(
  config: GpgConfig,
  inputPath: string,
  outputPath: string,
  passphrase?: string,
): Promise<string> {
  return runGpg(config, ["--output", outputPath, "--decrypt", inputPath], {
    passphrase,
    timeoutMs: 120_000,
  });
}
