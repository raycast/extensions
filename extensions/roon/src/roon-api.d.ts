// The Roon packages ship without types. Only the parts used here are described.
declare module "node-roon-api-transport" {
  import type { Settings, Zone, QueueUpdate } from "./view";

  export type ZonesUpdate = {
    zones?: Zone[];
    zones_added?: Zone[];
    zones_changed?: Zone[];
    zones_removed?: string[];
  };
  type Done = (error: string | false) => void;
  type Output = { output_id: string };

  export default class RoonApiTransport {
    control(zoneId: string, command: string, done: Done): void;
    seek(zoneId: string, how: "relative" | "absolute", seconds: number, done: Done): void;
    change_settings(zoneId: string, settings: Partial<Settings>, done: Done): void;
    change_volume(output: Output, how: "absolute" | "relative" | "relative_step", value: number, done: Done): void;
    mute(output: Output, how: "mute" | "unmute", done: Done): void;
    transfer_zone(fromId: string, toId: string, done: Done): void;
    play_from_here(zoneId: string, queueItemId: number, done: (message: { name: string } | undefined) => void): void;
    subscribe_zones(callback: (response: string, data: ZonesUpdate) => void): void;
    get_zones(callback: (error: string | false, data?: { zones: Zone[] }) => void): void;
    subscribe_queue(
      zoneId: string,
      count: number,
      callback: (response: string, data: QueueUpdate) => void,
    ): { unsubscribe: () => void };
  }
}

declare module "node-roon-api-browse" {
  import type { BrowseOptions, BrowseResult, LoadOptions, LoadResult } from "./browse";

  export default class RoonApiBrowse {
    browse(options: BrowseOptions, done: (error: string | false, body: BrowseResult) => void): void;
    load(options: LoadOptions, done: (error: string | false, body: LoadResult) => void): void;
  }
}

declare module "node-roon-api" {
  export type Connection = { transport: { host: string; port: number; close(): void } };
  export type Core = { moo: Connection; services: Record<string, unknown> };

  export default class RoonApi {
    constructor(options: {
      extension_id: string;
      display_name: string;
      display_version: string;
      publisher: string;
      email: string;
      log_level: string;
      get_persisted_state: () => object;
      set_persisted_state: (state: object) => void;
      core_paired: (core: Core) => void;
      core_unpaired: (core: Core) => void;
    });
    init_services(services: { required_services: unknown[] }): void;
    ws_connect(options: { host: string; port: number; onclose?: () => void; onerror?: () => void }): Connection;
    start_discovery(): void;
    stop_discovery(): void;
    disconnect_all(): void;
  }
}
