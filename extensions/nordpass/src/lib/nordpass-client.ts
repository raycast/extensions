import { classifyCliError, hasConsentPrompt, isValidJson } from "./cli-runner";
import { parseGenerateOutput, parseItemDetailOutput, parseItemListOutput, parseWhoamiOutput } from "./parsers";
import {
  type CommandRunner,
  type GeneratePassphraseOptions,
  type GeneratePasswordOptions,
  NordPassCliError,
  type VaultItemDetail,
  type VaultItemSummary,
  type VaultItemType,
  type WhoamiStatus,
} from "./types";

const SYNC_TIMEOUT_MS = 30_000;
const UNLOCK_TIMEOUT_MS = 45_000;

export interface NordPassClientOptions {
  runner: CommandRunner;
  account?: string;
}

export interface ListItemsOptions {
  type?: VaultItemType;
  folder?: string;
  search?: string;
  limit?: number;
}

export interface RequestExecutionOptions {
  signal?: AbortSignal;
}

export class NordPassClient {
  private readonly runner: CommandRunner;
  private readonly account?: string;

  constructor(options: NordPassClientOptions) {
    this.runner = options.runner;
    const trimmed = options.account?.trim();
    this.account = trimmed && trimmed.length > 0 ? trimmed : undefined;
  }

  private buildArgs(args: string[]): string[] {
    if (this.account) {
      return ["--account", this.account, ...args];
    }
    return args;
  }

  private async run(
    args: string[],
    options?: { stdinData?: string; timeoutMs?: number; signal?: AbortSignal; captureStdoutViaFile?: boolean },
  ): Promise<string> {
    const result = await this.runner({
      args: this.buildArgs(args),
      stdinData: options?.stdinData,
      timeoutMs: options?.timeoutMs,
      signal: options?.signal,
      captureStdoutViaFile: options?.captureStdoutViaFile,
    });
    if (result.exitCode !== 0) {
      throw classifyCliError(result);
    }
    // Check JSON validity before running prompt heuristics so a vault item titled
    // "Share usage data?" is never misclassified as CONSENT_REQUIRED.
    if (!isValidJson(result.stdout) && (hasConsentPrompt(result.stdout) || hasConsentPrompt(result.stderr))) {
      throw classifyCliError(result);
    }
    return result.stdout;
  }

  async whoami(execOptions?: RequestExecutionOptions): Promise<WhoamiStatus> {
    const stdout = await this.run(["whoami", "--format", "json"], { signal: execOptions?.signal });
    return parseWhoamiOutput(stdout);
  }

  async unlock(masterPassword: string): Promise<void> {
    if (masterPassword.length === 0) {
      throw new NordPassCliError("INVALID_PASSWORD", "Master password cannot be empty.");
    }
    await this.run(["unlock", "--password-stdin", "--format", "json"], {
      stdinData: `${masterPassword}\n`,
      timeoutMs: UNLOCK_TIMEOUT_MS,
    });
  }

  async lock(): Promise<void> {
    await this.run(["lock", "--format", "json"]);
  }

  async sync(): Promise<void> {
    await this.run(["sync"], { timeoutMs: SYNC_TIMEOUT_MS });
  }

  async listItems(options?: ListItemsOptions, execOptions?: RequestExecutionOptions): Promise<VaultItemSummary[]> {
    const args = ["item", "list"];
    if (options?.type && options.type !== "unknown") {
      args.push("--type", options.type);
    }
    if (options?.folder?.trim()) {
      args.push("--folder", options.folder.trim());
    }
    if (options?.search?.trim()) {
      args.push("--search", options.search.trim());
    }
    if (options?.limit !== undefined) {
      args.push("--limit", String(options.limit));
    }
    args.push("--format", "json");

    // Capture non-secret item summaries via an anonymous unlinked file so np's
    // synchronous exit cannot truncate large vaults at the 64KB POSIX pipe buffer.
    const stdout = await this.run(args, {
      signal: execOptions?.signal,
      captureStdoutViaFile: true,
    });
    return parseItemListOutput(stdout);
  }

  async getItem(id: string, execOptions?: RequestExecutionOptions): Promise<VaultItemDetail> {
    const stdout = await this.run(["item", "get", id, "--id-only", "--format", "json"], {
      signal: execOptions?.signal,
    });
    return parseItemDetailOutput(stdout);
  }

  async generatePassword(options?: GeneratePasswordOptions, execOptions?: RequestExecutionOptions): Promise<string[]> {
    const args = ["generate", "password"];
    if (options?.length !== undefined) {
      args.push("--length", String(options.length));
    }
    if (options?.uppercase) {
      args.push("--uppercase");
    }
    if (options?.lowercase) {
      args.push("--lowercase");
    }
    if (options?.digits) {
      args.push("--digits");
    }
    if (options?.symbols) {
      args.push("--symbols");
    }
    if (options?.noAmbiguous) {
      args.push("--no-ambiguous");
    }
    if (options?.count !== undefined) {
      args.push("--count", String(options.count));
    }
    args.push("--format", "json");

    const stdout = await this.run(args, { signal: execOptions?.signal });
    return parseGenerateOutput(stdout);
  }

  async generatePassphrase(
    options?: GeneratePassphraseOptions,
    execOptions?: RequestExecutionOptions,
  ): Promise<string[]> {
    const args = ["generate", "passphrase"];
    if (options?.words !== undefined) {
      args.push("--words", String(options.words));
    }
    if (options?.separator) {
      args.push("--separator", options.separator);
    }
    if (options?.capitalize) {
      args.push("--capitalize");
    }
    if (options?.includeDigit) {
      args.push("--include-digit");
    }
    if (options?.count !== undefined) {
      args.push("--count", String(options.count));
    }
    args.push("--format", "json");

    const stdout = await this.run(args, { signal: execOptions?.signal });
    return parseGenerateOutput(stdout);
  }
}
