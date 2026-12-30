import { Boxd } from "@boxd-sh/sdk";
import type {
  Machine,
  MachineCreateParams,
  MachineListParams,
  Region,
  RegionOption,
} from "@boxd-sh/sdk";
import { CredentialError } from "@/modules/boxd/lib/auth/credential-error";
import { mapSdkInvokeError } from "@/modules/boxd/lib/auth/map-sdk-error";
import { boxdApiBaseUrl, boxdApiKey } from "@/modules/boxd/lib/config";
import { CredentialErrorKind } from "@/modules/boxd/types/credentials";

class BoxdClient {
  constructor(private readonly client: Boxd) {}

  private async invokeSdk<T>(operation: () => Promise<T>): Promise<T> {
    if (boxdApiKey().length === 0) {
      throw new CredentialError(CredentialErrorKind.MissingApiKey);
    }
    try {
      return await operation();
    } catch (cause: unknown) {
      mapSdkInvokeError(cause);
    }
  }

  async listRegions(params?: { org?: string }): Promise<Region[]> {
    return this.invokeSdk(() => this.client.regions.list(params));
  }

  async getOrgDefaultRegion(org?: string): Promise<string | null> {
    return this.invokeSdk(() => this.client.orgs.getDefaultRegion(org));
  }

  async listMachines(params?: MachineListParams): Promise<Machine[]> {
    return this.invokeSdk(() => this.client.machines.list(params));
  }

  async createMachine(params: MachineCreateParams): Promise<Machine> {
    return this.invokeSdk(() => this.client.machines.create(params));
  }

  async deleteMachine(id: string, opts?: RegionOption): Promise<void> {
    return this.invokeSdk(() => this.client.machines.delete(id, opts));
  }

  async startMachine(id: string, opts?: RegionOption): Promise<void> {
    return this.invokeSdk(() => this.client.machines.start(id, opts));
  }

  async stopMachine(id: string, opts?: RegionOption): Promise<void> {
    return this.invokeSdk(() => this.client.machines.stop(id, opts));
  }

  async rebootMachine(id: string, opts?: RegionOption): Promise<void> {
    return this.invokeSdk(() => this.client.machines.reboot(id, opts));
  }

  async pauseMachine(
    id: string,
    opts?: RegionOption,
  ): Promise<{ suspendUs: number }> {
    return this.invokeSdk(() => this.client.machines.pause(id, opts));
  }

  async resumeMachine(
    id: string,
    opts?: RegionOption,
  ): Promise<{ resumeUs: number }> {
    return this.invokeSdk(() => this.client.machines.resume(id, opts));
  }

  async hibernateMachine(id: string, opts?: RegionOption): Promise<void> {
    return this.invokeSdk(() => this.client.machines.hibernate(id, opts));
  }

  async wakeMachine(id: string, opts?: RegionOption): Promise<void> {
    return this.invokeSdk(() => this.client.machines.wake(id, opts));
  }

  async shareMachine(id: string, opts?: RegionOption): Promise<void> {
    return this.invokeSdk(() => this.client.machines.share(id, opts));
  }

  async unshareMachine(id: string, opts?: RegionOption): Promise<void> {
    return this.invokeSdk(() => this.client.machines.unshare(id, opts));
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

function createBoxdClient(): BoxdClient {
  return new BoxdClient(
    new Boxd({ apiKey: boxdApiKey(), baseURL: boxdApiBaseUrl() }),
  );
}

/** Shared SDK client for the lifetime of the extension host. */
export const boxdClient = createBoxdClient();
