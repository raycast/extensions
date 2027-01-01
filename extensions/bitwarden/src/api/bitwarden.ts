import { environment, getPreferenceValues, LocalStorage, open, showToast, Toast } from "@raycast/api";
import { execa, ExecaChildProcess, ExecaError, ExecaReturnValue } from "execa";
import { existsSync, unlinkSync, writeFileSync, accessSync, constants, chmodSync } from "fs";
import { LOCAL_STORAGE_KEY, DEFAULT_SERVER_URL, CACHE_KEYS } from "~/constants/general";
import { VaultState, VaultStatus } from "~/types/general";
import { PasswordGeneratorOptions } from "~/types/passwords";
import { Folder, Item, ItemType, Reprompt } from "~/types/vault";
import { getPasswordGeneratingArgs } from "~/utils/passwords";
import { getServerUrlPreference } from "~/utils/preferences";
import {
  BiometricTimeoutError,
  BiometricUnlockError,
  EnsureCliBinError,
  InstalledCLINotFoundError,
  InvalidSessionTokenError,
  ManuallyThrownError,
  NotLoggedInError,
  PremiumFeatureError,
  SendInvalidPasswordError,
  SendNeedsPasswordError,
  tryExec,
  VaultIsLockedError,
  CLILaunchError,
} from "~/utils/errors";
import { join, dirname } from "path";
import { chmod, rename, rm } from "fs/promises";
import { decompressFile, removeFilesThatStartWith, unlinkAllSync, waitForFileAvailable } from "~/utils/fs";
import { download } from "~/utils/network";
import { captureException } from "~/utils/development";
import { ReceivedSend, Send, SendCreatePayload, SendType } from "~/types/send";
import { encodePayload, prepareSendPayload } from "~/api/bitwarden.helpers";
import { Cache } from "~/utils/cache";
import { platform } from "~/utils/platform";

type Env = {
  BITWARDENCLI_APPDATA_DIR: string;
  BW_CLIENTSECRET: string;
  BW_CLIENTID: string;
  PATH: string;
  NODE_EXTRA_CA_CERTS?: string;
  BW_SESSION?: string;
};

type ActionListeners = {
  login?: () => MaybePromise<void>;
  logout?: (reason?: string) => MaybePromise<void>;
  lock?: (reason?: string) => MaybePromise<void>;
  /** `password` is `null` when the vault was unlocked with biometrics */
  unlock?: (password: string | null, sessionToken: string) => MaybePromise<void>;
};

type ActionListenersMap<T extends keyof ActionListeners = keyof ActionListeners> = Map<T, Set<ActionListeners[T]>>;

type MaybeError<T = undefined> = { result: T; error?: undefined } | { result?: undefined; error: ManuallyThrownError };

type ExecProps = {
  /** Reset the time of the last command that accessed data or modified the vault, used to determine if the vault timed out */
  resetVaultTimeout: boolean;
  abortController?: AbortController;
  input?: string;
  env?: Record<string, string>;
  /** Kill the CLI process after this many milliseconds, used for commands that may wait on user interaction */
  timeout?: number;
};

type LockOptions = {
  /** The reason for locking the vault */
  reason?: string;
  /** Skip the CLI call if the last saved status says there is nothing to lock */
  skipIfLocked?: boolean;
  /** The callbacks are called before the operation is finished (optimistic) */
  immediate?: boolean;
};

type LogoutOptions = {
  /** The reason for locking the vault */
  reason?: string;
  /** The callbacks are called before the operation is finished (optimistic) */
  immediate?: boolean;
};

type UnlockOptions = {
  /** Synchronous check run right before adopting the new token so overlapping commits cannot race */
  shouldCommit?: () => boolean;
  /** Async check (e.g. shared storage) run before persisting unlocked status or committing */
  canCommit?: () => Promise<boolean>;
};

type ReceiveSendOptions = {
  savePath?: string;
  password?: string;
};

type CreateLoginItemOptions = {
  name: string;
  username?: string;
  password: string;
  folderId: string | null;
  uri?: string;
};

const { supportPath } = environment;

/** First CLI version with the desktop biometric unlock wired into `bw unlock` */
const MIN_BIOMETRIC_CLI_VERSION = "2026.11.1";
/** How long to wait for the Touch ID interaction before giving up (and reporting a timeout without restoring the window) */
const BIOMETRIC_UNLOCK_TIMEOUT_MS = 15_000;

/** Numeric comparison of dotted versions, e.g. compareVersions("2026.11.1", "2026.4.2") > 0 */
export function compareVersions(a: string, b: string): number {
  const parse = (version: string) =>
    version
      .trim()
      .replace(/^v/, "")
      .split(".")
      .map((part) => parseInt(part, 10) || 0);
  const aParts = parse(a);
  const bParts = parse(b);
  for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
    const diff = (aParts[i] ?? 0) - (bParts[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const Δ = "5"; // changing this forces a new bin download for people that had a failed one
const BinDownloadLogger = (() => {
  /* The idea of this logger is to write a log file when the bin download fails, so that we can let the extension crash,
   but fallback to the local cli path in the next launch. This allows the error to be reported in the issues dashboard. It uses files to keep it synchronous, as it's needed in the constructor.
   Although, the plan is to discontinue this method, if there's a better way of logging errors in the issues dashboard
   or there are no crashes reported with the bin download after some time. */
  const filePath = join(supportPath, `bw-bin-download-error-${Δ}.log`);
  return {
    logError: (error: any) => tryExec(() => writeFileSync(filePath, error?.message ?? "Unexpected error")),
    clearError: () => tryExec(() => unlinkSync(filePath)),
    hasError: () => tryExec(() => existsSync(filePath), false),
  };
})();

export const cliInfo = {
  version: "2026.11.2",
  get sha256() {
    if (platform === "windows") return "3df4c909169089a7dae44e7b023ddf6a256720535129e1d105181ac728afcf5e";
    if (process.arch === "arm64") return "477495a420fe11d8b04dae4738410488d32e4722d7b65eb5040a98e8dcd5f8e0";
    return "2297778036ae89b4f4c2e6e227a501c15a9683523e65f7299c6c60013e06a081";
  },
  downloadPage: "https://github.com/bitwarden/clients/releases",
  path: {
    get downloadedBin() {
      return join(supportPath, cliInfo.binFilenameVersioned);
    },
    get installedBin() {
      // We assume that it was installed using Chocolatey, if not, it's hard to make a good guess.
      if (platform === "windows") return "C:\\ProgramData\\chocolatey\\bin\\bw.exe";
      return process.arch === "arm64" ? "/opt/homebrew/bin/bw" : "/usr/local/bin/bw";
    },
    get bin() {
      return !BinDownloadLogger.hasError() ? this.downloadedBin : this.installedBin;
    },
  },
  get binFilename() {
    return platform === "windows" ? "bw.exe" : "bw";
  },
  get binFilenameVersioned() {
    const name = `bw-${this.version}`;
    return platform === "windows" ? `${name}.exe` : `${name}`;
  },
  get downloadUrl() {
    let archSuffix = "";
    if (platform === "macos") {
      archSuffix = process.arch === "arm64" ? "-arm64" : "";
    }

    return `${this.downloadPage}/download/cli-v${this.version}/bw-oss-${platform}${archSuffix}-${this.version}.zip`;
  },
} as const;

export class Bitwarden {
  private env: Env;
  private initPromise: Promise<void>;
  private tempSessionToken?: string;
  private actionListeners: ActionListenersMap = new Map();
  private preferences = getPreferenceValues<Preferences>();
  private cliPath: string;
  private toastInstance: Toast | undefined;
  wasCliUpdated = false;

  constructor(toastInstance?: Toast) {
    const { cliPath: cliPathPreference, clientId, clientSecret, serverCertsPath } = this.preferences;
    const serverUrl = getServerUrlPreference();

    this.toastInstance = toastInstance;
    this.cliPath = cliPathPreference || cliInfo.path.bin;
    this.env = {
      BITWARDENCLI_APPDATA_DIR: supportPath,
      BW_CLIENTSECRET: clientSecret.trim(),
      BW_CLIENTID: clientId.trim(),
      PATH: dirname(process.execPath),
      ...(serverUrl && serverCertsPath ? { NODE_EXTRA_CA_CERTS: serverCertsPath } : {}),
    };

    this.initPromise = (async (): Promise<void> => {
      await this.ensureCliBinary();
      void this.retrieveAndCacheCliVersion();
      await this.checkServerUrl(serverUrl);
    })();
  }

  private async ensureCliBinary(): Promise<void> {
    if (this.checkCliBinIsReady(this.cliPath)) return;
    if (this.cliPath === this.preferences.cliPath || this.cliPath === cliInfo.path.installedBin) {
      throw new InstalledCLINotFoundError(`Bitwarden CLI not found at ${this.cliPath}`);
    }
    if (BinDownloadLogger.hasError()) BinDownloadLogger.clearError();

    // remove old binaries to check if it's an update and because they are 100MB+
    const hadOldBinaries = await removeFilesThatStartWith("bw-", supportPath);
    const toast = await this.showToast({
      title: `${hadOldBinaries ? "Updating" : "Initializing"} Bitwarden CLI`,
      style: Toast.Style.Animated,
      primaryAction: { title: "Open Download Page", onAction: () => open(cliInfo.downloadPage) },
    });
    const tmpFileName = "bw.zip";
    const zipPath = join(supportPath, tmpFileName);

    try {
      try {
        toast.message = "Downloading...";
        await download(cliInfo.downloadUrl, zipPath, {
          onProgress: (percent) => (toast.message = `Downloading ${percent}%`),
          sha256: cliInfo.sha256,
        });
      } catch (downloadError) {
        toast.title = "Failed to download Bitwarden CLI";
        throw downloadError;
      }

      try {
        toast.message = "Extracting...";
        await decompressFile(zipPath, supportPath);
        const decompressedBinPath = join(supportPath, cliInfo.binFilename);

        // For some reason this rename started throwing an error after succeeding, so for now we're just
        // catching it and checking if the file exists ¯\_(ツ)_/¯
        await rename(decompressedBinPath, this.cliPath).catch(() => null);
        await waitForFileAvailable(this.cliPath);

        await chmod(this.cliPath, "755");
        await rm(zipPath, { force: true });

        Cache.set(CACHE_KEYS.CLI_VERSION, cliInfo.version);
        this.wasCliUpdated = true;

        // clear the data.json file to avoid issues with the new binary
        const dataJsonPath = join(supportPath, "data.json");
        tryExec(() => unlinkSync(dataJsonPath));
        // clear stored server URL so checkServerUrl() re-configures the CLI
        await LocalStorage.removeItem(LOCAL_STORAGE_KEY.SERVER_URL);
      } catch (extractError) {
        toast.title = "Failed to extract Bitwarden CLI";
        throw extractError;
      }
      await toast.hide();
    } catch (error) {
      toast.message = error instanceof EnsureCliBinError ? error.message : "Please try again";
      toast.style = Toast.Style.Failure;

      unlinkAllSync(zipPath, this.cliPath);

      if (!environment.isDevelopment) BinDownloadLogger.logError(error);
      if (error instanceof Error) throw new EnsureCliBinError(error.message, error.stack);
      throw error;
    } finally {
      await toast.restore();
    }
  }

  private async retrieveAndCacheCliVersion(): Promise<void> {
    try {
      const version = this.cliPath === cliInfo.path.downloadedBin ? cliInfo.version : (await this.getVersion()).result;
      if (version && Cache.get(CACHE_KEYS.CLI_VERSION) !== version) Cache.set(CACHE_KEYS.CLI_VERSION, version);
    } catch (error) {
      captureException("Failed to retrieve and cache cli version", error, { captureToRaycast: true });
    }
  }

  private checkCliBinIsReady(filePath: string): boolean {
    try {
      if (!existsSync(this.cliPath)) return false;
      accessSync(filePath, constants.X_OK);
      return true;
    } catch {
      chmodSync(filePath, "755");
      return true;
    }
  }

  setSessionToken(token: string): void {
    this.env = {
      ...this.env,
      BW_SESSION: token,
    };
  }

  clearSessionToken(): void {
    delete this.env.BW_SESSION;
  }

  withSession(token: string): this {
    this.tempSessionToken = token;
    return this;
  }

  async initialize(): Promise<this> {
    await this.initPromise;
    return this;
  }

  async checkServerUrl(serverUrl: string | undefined): Promise<void> {
    // Check the CLI has been configured to use the preference Url
    const storedServer = await LocalStorage.getItem<string>(LOCAL_STORAGE_KEY.SERVER_URL);
    if (!serverUrl && !storedServer) return;
    if (storedServer === serverUrl) return;

    // Update the server Url
    const toast = await this.showToast({
      style: Toast.Style.Animated,
      title: "Switching server...",
      message: "Bitwarden server preference changed",
    });
    try {
      try {
        await this.logout();
      } catch {
        // It doesn't matter if we weren't logged in.
      }
      // If URL is empty, set it to the default
      await this.exec(["config", "server", serverUrl || DEFAULT_SERVER_URL], { resetVaultTimeout: false });
      if (serverUrl) {
        await LocalStorage.setItem(LOCAL_STORAGE_KEY.SERVER_URL, serverUrl);
      } else {
        await LocalStorage.removeItem(LOCAL_STORAGE_KEY.SERVER_URL);
      }

      toast.style = Toast.Style.Success;
      toast.title = "Success";
      toast.message = "Bitwarden server changed";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to switch server";
      if (error instanceof Error) {
        toast.message = error.message;
      } else {
        toast.message = "Unknown error occurred";
      }
    } finally {
      await toast.restore();
    }
  }

  private async exec(args: string[], options: ExecProps): Promise<ExecaChildProcess> {
    const { abortController, input = "", resetVaultTimeout, env: envOverrides, timeout } = options ?? {};

    let env = this.env;
    if (this.tempSessionToken) {
      env = { ...env, BW_SESSION: this.tempSessionToken };
      this.tempSessionToken = undefined;
    }
    if (envOverrides) env = { ...env, ...envOverrides };

    const result = await execa(this.cliPath, args, {
      input,
      env,
      signal: abortController?.signal,
      timeout,
    });

    if (this.isPromptWaitingForMasterPassword(result)) {
      /* since we have the session token in the env, the password 
      should not be requested, unless the vault is locked */
      await this.lock();
      throw new VaultIsLockedError();
    }

    if (resetVaultTimeout) {
      await LocalStorage.setItem(LOCAL_STORAGE_KEY.LAST_ACTIVITY_TIME, new Date().toISOString());
    }

    return result;
  }

  async getVersion(): Promise<MaybeError<string>> {
    try {
      const { stdout: result } = await this.exec(["--version"], { resetVaultTimeout: false });
      return { result };
    } catch (execError) {
      captureException("Failed to get cli version", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async login(): Promise<MaybeError> {
    try {
      await this.exec(["login", "--apikey"], { resetVaultTimeout: true });
      await this.saveLastVaultStatus("login", "locked");
      await this.callActionListeners("login");
      return { result: undefined };
    } catch (execError) {
      captureException("Failed to login", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async logout(options?: LogoutOptions): Promise<MaybeError> {
    const { reason, immediate = false } = options ?? {};
    try {
      if (immediate) await this.handlePostLogout(reason);

      await this.exec(["logout"], { resetVaultTimeout: false });
      await this.saveLastVaultStatus("logout", "unauthenticated");
      if (!immediate) await this.handlePostLogout(reason);
      return { result: undefined };
    } catch (execError) {
      captureException("Failed to logout", execError);
      const { error } = await this.handleCommonErrors(execError, { skipInvalidSessionTokenLogout: true });
      if (!error) throw execError;
      return { error };
    }
  }

  async lock(options?: LockOptions): Promise<MaybeError> {
    const { reason, skipIfLocked = false, immediate = false } = options ?? {};
    try {
      if (immediate) await this.callActionListeners("lock", reason);
      if (skipIfLocked && !this.env.BW_SESSION && !this.tempSessionToken) {
        const lastStatus = await LocalStorage.getItem<VaultStatus>(LOCAL_STORAGE_KEY.VAULT_LAST_STATUS);
        if (lastStatus === "locked" || lastStatus === "unauthenticated") {
          this.clearSessionToken();
          return { result: undefined };
        }
      }

      await this.exec(["lock"], { resetVaultTimeout: false });
      this.clearSessionToken();
      await this.saveLastVaultStatus("lock", "locked");
      if (!immediate) await this.callActionListeners("lock", reason);
      return { result: undefined };
    } catch (execError) {
      captureException("Failed to lock vault", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  private async canCommitUnlock(options?: UnlockOptions): Promise<boolean> {
    if (options?.canCommit && !(await options.canCommit())) return false;
    if (options?.shouldCommit && !options.shouldCommit()) return false;
    return true;
  }

  private async commitUnlock(
    password: string | null,
    sessionToken: string,
    options?: UnlockOptions
  ): Promise<MaybeError<string>> {
    if (!(await this.canCommitUnlock(options))) {
      return { error: new ManuallyThrownError("Unlock superseded by a newer session state") };
    }
    await this.saveLastVaultStatus("unlock", "unlocked");
    if (!(await this.canCommitUnlock(options))) {
      return { error: new ManuallyThrownError("Unlock superseded by a newer session state") };
    }
    // No awaits between setting BW_SESSION and invoking the unlock listener, which
    // advances sessionGenerationRef synchronously before its first await.
    this.setSessionToken(sessionToken);
    await this.callActionListeners("unlock", password, sessionToken);
    return { result: sessionToken };
  }

  async unlock(password: string, options?: UnlockOptions): Promise<MaybeError<string>> {
    try {
      if (!(await this.canCommitUnlock(options))) {
        return { error: new ManuallyThrownError("Unlock superseded by a newer session state") };
      }
      this.clearSessionToken();
      const result = await this.exec(["unlock", "--passwordenv", "BW_PASSWORD", "--raw"], {
        resetVaultTimeout: true,
        env: { BW_PASSWORD: password },
      });

      const sessionToken = result.stdout;
      if (!sessionToken.trim()) throw new InvalidSessionTokenError();

      return await this.commitUnlock(password, sessionToken, options);
    } catch (execError) {
      captureException("Failed to unlock vault", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  /**
   * Unlocks the vault using the CLI's desktop biometric integration (Touch ID on macOS).
   * Requires a CLI that wires biometrics into `bw unlock` (2026.11.1+) and the Bitwarden
   * desktop app running with biometric unlock enabled; the server must deliver the
   * `biometrics-sdk-ipc` feature flag to the CLI. The CLI itself falls back to an
   * interactive master password prompt when biometrics are unavailable, which cannot be
   * answered here — that outcome is surfaced as a {@link BiometricUnlockError}.
   */
  async unlockWithBiometrics(options?: UnlockOptions): Promise<MaybeError<string>> {
    try {
      await this.assertBiometricsAvailable();
      if (!(await this.canCommitUnlock(options))) {
        return { error: new ManuallyThrownError("Unlock superseded by a newer session state") };
      }

      this.clearSessionToken();
      let execResult: ExecaReturnValue;
      try {
        // `input: "\n"`: when biometrics are dismissed/canceled the CLI falls back to an
        // interactive inquirer master-password prompt. With a closed empty stdin that
        // prompt never settles and the CLI hangs until our timeout; a newline makes the
        // prompt resolve instantly with an empty password, the CLI errors out
        // ("Invalid master password" on stderr) and we classify it as a cancellation.
        execResult = await this.exec(["unlock", "--raw"], {
          resetVaultTimeout: true,
          timeout: BIOMETRIC_UNLOCK_TIMEOUT_MS,
          input: "\n",
        });
      } catch (execError) {
        // The CLI fell back to the interactive master-password prompt (biometrics
        // unavailable, dismissed or timed out) — the prompt cannot be answered here.
        const execaError = execError as ExecaError;
        const stderr = execaError.stderr ?? "";
        const timedOut = execaError.timedOut === true || /timed out/i.test((execError as Error).message);
        if (timedOut) {
          throw new BiometricTimeoutError("Touch ID timed out. Reopen Raycast to try again.");
        }
        if (execError instanceof VaultIsLockedError || /master password/i.test(stderr)) {
          throw new BiometricUnlockError("Touch ID did not complete. Unlock with your master password instead.");
        }
        throw execError;
      }

      const sessionToken = execResult.stdout;
      if (!sessionToken.trim()) throw new InvalidSessionTokenError();

      return await this.commitUnlock(null, sessionToken, options);
    } catch (execError) {
      // Pre-check failures are already displayable; surface them through the result contract.
      if (execError instanceof BiometricUnlockError) return { error: execError };
      captureException("Failed to unlock vault with biometrics", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  /**
   * Pre-flight check for {@link unlockWithBiometrics}: verifies the CLI supports the
   * desktop biometric integration and the desktop app is running. Call this before
   * hiding the Raycast window so detectable problems can be shown in the UI.
   */
  async ensureBiometricsAvailable(): Promise<MaybeError> {
    try {
      await this.assertBiometricsAvailable();
      return { result: undefined };
    } catch (error) {
      if (error instanceof BiometricUnlockError) return { error };
      captureException("Failed to check biometrics availability", error);
      return { error: new BiometricUnlockError() };
    }
  }

  private async assertBiometricsAvailable(): Promise<void> {
    const cachedVersion = Cache.get(CACHE_KEYS.CLI_VERSION) as string | undefined;
    const version = cachedVersion || (await this.getVersion()).result;
    if (version && compareVersions(version, MIN_BIOMETRIC_CLI_VERSION) < 0) {
      throw new BiometricUnlockError(
        `Biometric unlock requires Bitwarden CLI ${MIN_BIOMETRIC_CLI_VERSION} or newer (found ${version}). Set the "Bitwarden CLI Path" preference to your local CLI installation.`
      );
    }
    if (!(await this.isDesktopAppRunning())) {
      throw new BiometricUnlockError("The Bitwarden desktop app must be running to unlock with Touch ID.");
    }
  }

  private async isDesktopAppRunning(): Promise<boolean> {
    if (platform !== "macos") return true;
    try {
      await execa("pgrep", ["-x", "Bitwarden"]);
      return true;
    } catch {
      return false;
    }
  }

  async sync(): Promise<MaybeError> {
    try {
      await this.exec(["sync"], { resetVaultTimeout: true });
      return { result: undefined };
    } catch (execError) {
      captureException("Failed to sync vault", execError);
      const { error } = await this.handleCommonErrors(execError, { skipInvalidSessionTokenLogout: true });
      if (!error) throw execError;
      return { error };
    }
  }

  async getItem(id: string): Promise<MaybeError<Item>> {
    try {
      const { stdout } = await this.exec(["get", "item", id], { resetVaultTimeout: true });
      return { result: JSON.parse<Item>(stdout) };
    } catch (execError) {
      captureException("Failed to get item", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async listItems(): Promise<MaybeError<Item[]>> {
    try {
      const { stdout } = await this.exec(["list", "items"], { resetVaultTimeout: true });
      const items = JSON.parse<Item[]>(stdout);
      // Filter out items without a name property (they are not displayed in the bitwarden app)
      return { result: items.filter((item: Item) => !!item.name) };
    } catch (execError) {
      captureException("Failed to list items", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async createLoginItem(options: CreateLoginItemOptions): Promise<MaybeError<Item>> {
    try {
      const item = {
        type: ItemType.LOGIN,
        name: options.name,
        folderId: options.folderId || null,
        notes: null,
        favorite: false,
        reprompt: Reprompt.NO,
        fields: [],
        passwordHistory: [],
        login: {
          username: options.username || null,
          password: options.password,
          totp: null,
          uris: options.uri ? [{ match: null, uri: options.uri }] : [],
        },
      };

      const { stdout } = await this.exec(["create", "item", encodePayload(item)], { resetVaultTimeout: true });
      return { result: JSON.parse<Item>(stdout) };
    } catch (execError) {
      captureException("Failed to create login item", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  /** Applies `applyEdits` to the latest stored version of the item, so fields the caller doesn't touch are kept */
  async editItem(id: string, applyEdits: (current: Item) => Item): Promise<MaybeError<Item>> {
    try {
      const { result: current, error: getError } = await this.getItem(id);
      if (getError) throw getError;

      const encodedItem = encodePayload(applyEdits(current));
      // passed through stdin so the item never shows up in the command line of a captured error
      const { stdout } = await this.exec(["edit", "item", id], { input: encodedItem, resetVaultTimeout: true });
      return { result: JSON.parse<Item>(stdout) };
    } catch (execError) {
      captureException("Failed to edit item", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  /** Moves the item to the trash, where it can still be restored from Bitwarden */
  async deleteItem(id: string): Promise<MaybeError> {
    try {
      await this.exec(["delete", "item", id], { resetVaultTimeout: true });
      return { result: undefined };
    } catch (execError) {
      captureException("Failed to delete item", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async listFolders(): Promise<MaybeError<Folder[]>> {
    try {
      const { stdout } = await this.exec(["list", "folders"], { resetVaultTimeout: true });
      return { result: JSON.parse<Folder[]>(stdout) };
    } catch (execError) {
      captureException("Failed to list folder", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async createFolder(name: string): Promise<MaybeError> {
    try {
      await this.exec(["create", "folder", encodePayload({ name })], { resetVaultTimeout: true });
      return { result: undefined };
    } catch (execError) {
      captureException("Failed to create folder", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async getTotp(id: string): Promise<MaybeError<string>> {
    try {
      // this could return something like "Not found." but checks for totp code are done before calling this function
      const { stdout } = await this.exec(["get", "totp", id], { resetVaultTimeout: true });
      return { result: stdout };
    } catch (execError) {
      captureException("Failed to get TOTP", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async status(): Promise<MaybeError<VaultState>> {
    try {
      const { stdout } = await this.exec(["status"], { resetVaultTimeout: false });
      return { result: JSON.parse<VaultState>(stdout) };
    } catch (execError) {
      captureException("Failed to get status", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async checkLockStatus(): Promise<VaultStatus> {
    try {
      await this.exec(["unlock", "--check"], { resetVaultTimeout: false });
      await this.saveLastVaultStatus("checkLockStatus", "unlocked");
      return "unlocked";
    } catch (error) {
      captureException("Failed to check lock status", error);
      const errorMessage = (error as ExecaError).stderr;
      if (errorMessage === "Vault is locked.") {
        await this.saveLastVaultStatus("checkLockStatus", "locked");
        return "locked";
      }
      await this.saveLastVaultStatus("checkLockStatus", "unauthenticated");
      return "unauthenticated";
    }
  }

  async getTemplate<T = any>(type: string): Promise<MaybeError<T>> {
    try {
      const { stdout } = await this.exec(["get", "template", type], { resetVaultTimeout: true });
      return { result: JSON.parse<T>(stdout) };
    } catch (execError) {
      captureException("Failed to get template", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async generatePassword(options?: PasswordGeneratorOptions, abortController?: AbortController): Promise<string> {
    const args = options ? getPasswordGeneratingArgs(options) : [];
    const { stdout } = await this.exec(["generate", ...args], { abortController, resetVaultTimeout: false });
    return stdout;
  }

  async listSends(): Promise<MaybeError<Send[]>> {
    try {
      const { stdout } = await this.exec(["send", "list"], { resetVaultTimeout: true });
      return { result: JSON.parse<Send[]>(stdout) };
    } catch (execError) {
      captureException("Failed to list sends", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async createSend(values: SendCreatePayload): Promise<MaybeError<Send>> {
    try {
      const { error: templateError, result: template } = await this.getTemplate(
        values.type === SendType.Text ? "send.text" : "send.file"
      );
      if (templateError) throw templateError;

      const encodedPayload = encodePayload(prepareSendPayload(template, values));
      const { stdout } = await this.exec(["send", "create", encodedPayload], { resetVaultTimeout: true });

      return { result: JSON.parse<Send>(stdout) };
    } catch (execError) {
      captureException("Failed to create send", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async editSend(values: SendCreatePayload): Promise<MaybeError<Send>> {
    try {
      const { stdout } = await this.exec(["send", "edit", encodePayload(values)], { resetVaultTimeout: true });
      return { result: JSON.parse<Send>(stdout) };
    } catch (execError) {
      captureException("Failed to delete send", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async deleteSend(id: string): Promise<MaybeError> {
    try {
      await this.exec(["send", "delete", id], { resetVaultTimeout: true });
      return { result: undefined };
    } catch (execError) {
      captureException("Failed to delete send", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async removeSendPassword(id: string): Promise<MaybeError> {
    try {
      await this.exec(["send", "remove-password", id], { resetVaultTimeout: true });
      return { result: undefined };
    } catch (execError) {
      captureException("Failed to remove send password", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async receiveSendInfo(url: string, options?: ReceiveSendOptions): Promise<MaybeError<ReceivedSend>> {
    try {
      const { stdout, stderr } = await this.exec(["send", "receive", url, "--obj"], {
        resetVaultTimeout: true,
        input: options?.password,
      });
      if (!stdout && /Invalid password/i.test(stderr)) return { error: new SendInvalidPasswordError() };
      if (!stdout && /Send password/i.test(stderr)) return { error: new SendNeedsPasswordError() };

      return { result: JSON.parse<ReceivedSend>(stdout) };
    } catch (execError) {
      const errorMessage = (execError as ExecaError).stderr;
      if (/Invalid password/gi.test(errorMessage)) return { error: new SendInvalidPasswordError() };
      if (/Send password/gi.test(errorMessage)) return { error: new SendNeedsPasswordError() };

      captureException("Failed to receive send obj", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  async receiveSend(url: string, options?: ReceiveSendOptions): Promise<MaybeError<string>> {
    try {
      const { savePath, password } = options ?? {};
      const args = ["send", "receive", url];
      if (savePath) args.push("--output", savePath);
      const { stdout } = await this.exec(args, { resetVaultTimeout: true, input: password });
      return { result: stdout };
    } catch (execError) {
      captureException("Failed to receive send", execError);
      const { error } = await this.handleCommonErrors(execError);
      if (!error) throw execError;
      return { error };
    }
  }

  // utils below

  async saveLastVaultStatus(callName: string, status: VaultStatus): Promise<void> {
    await LocalStorage.setItem(LOCAL_STORAGE_KEY.VAULT_LAST_STATUS, status);
  }

  async getLastSavedVaultStatus(): Promise<VaultStatus | undefined> {
    const lastSavedStatus = await LocalStorage.getItem<VaultStatus>(LOCAL_STORAGE_KEY.VAULT_LAST_STATUS);
    if (!lastSavedStatus) {
      const vaultStatus = await this.status();
      return vaultStatus.result?.status;
    }
    return lastSavedStatus;
  }

  private isPromptWaitingForMasterPassword(result: ExecaReturnValue): boolean {
    return !!(result.stderr && result.stderr.includes("Master password"));
  }

  private async handlePostLogout(reason?: string): Promise<void> {
    this.clearSessionToken();
    await this.callActionListeners("logout", reason);
  }

  private async handleCommonErrors(
    error: any,
    options?: { skipInvalidSessionTokenLogout?: boolean }
  ): Promise<{ error?: ManuallyThrownError }> {
    if (!(error instanceof Error)) return {};

    const stderr = (error as ExecaError).stderr;
    const message = error.message;
    if (!stderr && !message) return {};

    const errorContent = [stderr, message].filter(Boolean).join(",");

    // Already translated, e.g. rethrown by lock() after a failed status check
    if (error instanceof CLILaunchError) return { error };
    // macOS dynamic loader failure, typically a broken Homebrew installation of Node
    if (/Library not loaded/i.test(errorContent)) {
      const advice = this.preferences.cliPath
        ? "Reinstall it, or clear the Bitwarden CLI Path preference."
        : "Please reinstall it.";
      return { error: new CLILaunchError(`Bitwarden CLI can't start. ${advice}`, stderr, error.stack) };
    }

    const { skipInvalidSessionTokenLogout = false } = options ?? {};

    if (/not logged in/i.test(errorContent)) {
      await this.handlePostLogout("Not logged in");
      return { error: new NotLoggedInError("Not logged in") };
    }
    if (/Premium status/i.test(errorContent)) {
      return { error: new PremiumFeatureError() };
    }
    if (/Invalid session token/i.test(errorContent)) {
      if (!skipInvalidSessionTokenLogout) {
        await this.logout({ reason: "Invalid session token", immediate: true });
      }
      return { error: new InvalidSessionTokenError() };
    }
    return {};
  }

  setActionListener<A extends keyof ActionListeners>(action: A, listener: ActionListeners[A]): this {
    const listeners = this.actionListeners.get(action);
    if (listeners && listeners.size > 0) {
      listeners.add(listener);
    } else {
      this.actionListeners.set(action, new Set([listener]));
    }
    return this;
  }

  removeActionListener<A extends keyof ActionListeners>(action: A, listener: ActionListeners[A]): this {
    const listeners = this.actionListeners.get(action);
    if (listeners && listeners.size > 0) {
      listeners.delete(listener);
    }
    return this;
  }

  private async callActionListeners<A extends keyof ActionListeners>(
    action: A,
    ...args: Parameters<NonNullable<ActionListeners[A]>>
  ) {
    const listeners = this.actionListeners.get(action);
    if (listeners && listeners.size > 0) {
      for (const listener of listeners) {
        try {
          await (listener as any)?.(...args);
        } catch (error) {
          captureException(`Error calling bitwarden action listener for ${action}`, error);
          if (action === "unlock") throw error;
        }
      }
    }
  }

  private showToast = async (toastOpts: Toast.Options): Promise<Toast & { restore: () => Promise<void> }> => {
    if (this.toastInstance) {
      const previousStateToastOpts: Toast.Options = {
        message: this.toastInstance.message,
        title: this.toastInstance.title,
        primaryAction: this.toastInstance.primaryAction,
        secondaryAction: this.toastInstance.secondaryAction,
      };

      if (toastOpts.style) this.toastInstance.style = toastOpts.style;
      this.toastInstance.message = toastOpts.message;
      this.toastInstance.title = toastOpts.title;
      this.toastInstance.primaryAction = toastOpts.primaryAction;
      this.toastInstance.secondaryAction = toastOpts.secondaryAction;
      await this.toastInstance.show();

      return Object.assign(this.toastInstance, {
        restore: async () => {
          await this.showToast(previousStateToastOpts);
        },
      });
    } else {
      const toast = await showToast(toastOpts);
      return Object.assign(toast, { restore: () => toast.hide() });
    }
  };
}
