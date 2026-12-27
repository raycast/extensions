import { assertSuccess, type CliResult, parseJson, type RunOptions } from "./cli";
import type { VaultInput, VaultItem } from "./vault";

export type Scope = "client" | "server" | "shared";

export interface Folder {
  id: string;
  name: string;
}

export interface Environment {
  id: string;
  name: string;
  color: string | null;
  folders: Folder[];
}

export interface Project {
  id: string;
  name: string;
  isArchived: boolean;
  organization: { id: string; name: string | null } | null;
  canEdit: boolean;
  environments: Environment[];
}

export interface SecretName {
  name: string;
  scope: Scope;
  folder: string | null;
}

export interface EnvironmentRef {
  projectId: string;
  environment: string;
}

export interface SecretRef extends EnvironmentRef {
  folder: string | null;
  key: string;
  scope: Scope;
}

export type Runner = (args: string[], options?: RunOptions) => Promise<CliResult>;

/** `--name=value` keeps a value that starts with a dash from being read as an option. */
function target(ref: EnvironmentRef & { folder?: string | null }): string[] {
  return [
    `--project=${ref.projectId}`,
    `--environment=${ref.environment}`,
    ...(ref.folder ? [`--folder=${ref.folder}`] : []),
  ];
}

/** Every call the extension makes to the CLI. */
export class Relic {
  constructor(private readonly run: Runner) {}

  async projects(): Promise<Project[]> {
    const projects = parseJson<Project[]>(await this.run(["projects", "--json"]));
    return projects.filter((project) => !project.isArchived);
  }

  async secretNames(ref: EnvironmentRef): Promise<SecretName[]> {
    const result = await this.run(["secrets", ...target(ref), "--json"]);
    return parseJson<{ secrets: SecretName[] }>(result).secrets;
  }

  async secretValue(ref: SecretRef): Promise<string> {
    const result = await this.run([
      "secrets",
      "get",
      ...target(ref),
      `--scope=${ref.scope}`,
      "--json",
      "--",
      ref.key,
    ]);
    return parseJson<{ value: string }>(result).value;
  }

  async setSecret(ref: SecretRef, value: string): Promise<"created" | "updated"> {
    const result = await this.run(
      ["secrets", "set", ...target(ref), `--scope=${ref.scope}`, "--json", "--", ref.key],
      // The CLI drops one trailing newline, so add one to keep the value exact.
      { input: `${value}\n` },
    );
    return parseJson<{ status: "created" | "updated" }>(result, [value]).status;
  }

  async deleteSecret(ref: SecretRef): Promise<void> {
    const result = await this.run([
      "secrets",
      "delete",
      ...target(ref),
      `--scope=${ref.scope}`,
      "--yes",
      "--json",
      "--",
      ref.key,
    ]);
    parseJson(result);
  }

  async vaultItems(): Promise<VaultItem[]> {
    return parseJson<VaultItem[]>(await this.run(["vault", "list", "--with-expiry", "--json"]));
  }

  async vaultFields(id: string): Promise<string[]> {
    const result = await this.run(["vault", "show", "--json", "--", id]);
    return parseJson<{ fields: string[] }>(result).fields;
  }

  async addVaultItem(input: VaultInput): Promise<void> {
    const result = await this.run(["vault", "add", "--stdin", "--json"], {
      input: JSON.stringify(input),
    });
    parseJson(result, Object.values(input.fields));
  }

  async deleteVaultItem(id: string): Promise<void> {
    assertSuccess(await this.run(["vault", "delete", "--yes", "--", id]));
  }
}
