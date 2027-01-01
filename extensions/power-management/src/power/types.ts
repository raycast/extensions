export enum PowerMode {
  Automatic = "automatic",
  Low = "low",
  High = "high",
}

export enum PowerSource {
  AC = "ac",
  Battery = "battery",
}

export type PowerModeTarget = PowerSource | "all";

export interface PowerStatus {
  adapterWatts?: number;
  batteryPercentage?: number;
  powerSource?: PowerSource;
  mode?: PowerMode;
}

export type PowerProfiles = Partial<Record<PowerSource, PowerMode>>;

export interface PowerBackend {
  systemSettingsUrl: string;
  getStatus(showAdapterWattage: boolean): Promise<PowerStatus>;
  getPowerSource(): Promise<PowerSource | undefined>;
  getActiveMode(): Promise<PowerMode | undefined>;
  getProfiles(): Promise<PowerProfiles>;
  getSupportedModes(source: PowerSource): Promise<PowerMode[]>;
  setMode(mode: PowerMode, target: PowerModeTarget): Promise<void>;
}
