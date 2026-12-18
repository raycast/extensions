export type VaultItemType =
  | "password"
  | "note"
  | "card"
  | "identity"
  | "passkey"
  | "document"
  | "api_credential"
  | "server"
  | "database"
  | "ssh_key"
  | "unknown";

export interface VaultField {
  key: string;
  label: string;
  value: string;
  secret: boolean;
  isUrl?: boolean;
  isTotp?: boolean;
}

export interface VaultItemSummary {
  id: string;
  title: string;
  type: VaultItemType;
  username?: string;
  url?: string;
  folder?: string;
  raw: Record<string, unknown>;
}

export interface VaultItemDetail extends VaultItemSummary {
  fields: VaultField[];
  note?: string;
  password?: string;
  totp?: string;
}

export interface WhoamiStatus {
  authenticated: boolean;
  sessionValid: boolean;
  email: string | null;
  vaultUnlocked: boolean;
  environment: string;
}

export type NordPassErrorCode =
  | "CLI_NOT_FOUND"
  | "CLI_BUSY"
  | "NOT_AUTHENTICATED"
  | "VAULT_LOCKED"
  | "INVALID_PASSWORD"
  | "CONSENT_REQUIRED"
  | "ITEM_NOT_FOUND"
  | "TIMEOUT"
  | "COMMAND_FAILED";

export class NordPassCliError extends Error {
  public readonly code: NordPassErrorCode;
  public readonly hints: string[];
  public readonly exitCode?: number;
  public readonly rawOutput?: string;

  constructor(
    code: NordPassErrorCode,
    message: string,
    options?: { hints?: string[]; exitCode?: number; rawOutput?: string },
  ) {
    super(message);
    this.name = "NordPassCliError";
    this.code = code;
    this.hints = options?.hints ?? [];
    this.exitCode = options?.exitCode;
    this.rawOutput = options?.rawOutput;
  }
}

export interface CommandExecutionRequest {
  args: string[];
  stdinData?: string;
  timeoutMs?: number;
  busyGraceMs?: number;
}

export interface CommandExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export type CommandRunner = (req: CommandExecutionRequest) => Promise<CommandExecutionResult>;

export interface GeneratePasswordOptions {
  length?: number;
  uppercase?: boolean;
  lowercase?: boolean;
  digits?: boolean;
  symbols?: boolean;
  noAmbiguous?: boolean;
  count?: number;
}

export type PassphraseSeparator = "hyphen" | "underscore" | "space" | "comma" | "period";

export interface GeneratePassphraseOptions {
  words?: number;
  separator?: PassphraseSeparator;
  capitalize?: boolean;
  includeDigit?: boolean;
  count?: number;
}
