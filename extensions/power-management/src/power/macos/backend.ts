import { PowerMode, PowerSource, type PowerBackend, type PowerModeTarget } from "../types";
import { readPmset, writePmset } from "./pmset";

const powerModeValues: Record<PowerMode, string> = {
  [PowerMode.Automatic]: "0",
  [PowerMode.Low]: "1",
  [PowerMode.High]: "2",
};

const powerSourceHeadings: Record<PowerSource, string> = {
  [PowerSource.AC]: "AC Power",
  [PowerSource.Battery]: "Battery Power",
};

const targetFlags: Record<PowerModeTarget, string> = {
  all: "-a",
  [PowerSource.AC]: "-c",
  [PowerSource.Battery]: "-b",
};

function parsePowerMode(settings: string): PowerMode | undefined {
  const value = /^[ \t]+(?:low)?powermode[ \t]+([012])[ \t]*$/m.exec(settings)?.[1];
  if (value === powerModeValues[PowerMode.Automatic]) return PowerMode.Automatic;
  if (value === powerModeValues[PowerMode.Low]) return PowerMode.Low;
  if (value === powerModeValues[PowerMode.High]) return PowerMode.High;
}

function findProfile(output: string, heading: string): string {
  const header = `${heading.toLowerCase()}:`;
  return (
    output
      .toLowerCase()
      .split(/^(?=\S)/m)
      .find((profile) => profile.startsWith(header)) ?? ""
  );
}

function parsePowerSource(batteryStatus: string): PowerSource | undefined {
  const source = /^Now drawing from '([^']+)'/m.exec(batteryStatus)?.[1];
  if (source === powerSourceHeadings[PowerSource.AC]) return PowerSource.AC;
  if (source === powerSourceHeadings[PowerSource.Battery]) return PowerSource.Battery;
}

async function getAdapterWatts(): Promise<number | undefined> {
  const output = await readPmset("-g", "adapter").catch(() => "");
  const watts = Number(/^[ \t]*Wattage[ \t]*=[ \t]*(\d+)[ \t]*W[ \t]*$/m.exec(output)?.[1]);
  return watts > 0 ? watts : undefined;
}

async function getActiveMode(): Promise<PowerMode | undefined> {
  return parsePowerMode(await readPmset("-g"));
}

export const macOSPowerBackend: PowerBackend = {
  systemSettingsUrl: "x-apple.systempreferences:com.apple.Battery-Settings.extension",

  async getStatus(showAdapterWattage) {
    const batteryStatus = await readPmset("-g", "batt");
    const charge = /^[ \t]*-InternalBattery-.*?[ \t](\d{1,3})%;/m.exec(batteryStatus)?.[1];
    const powerSource = parsePowerSource(batteryStatus);
    const [mode, adapterWatts] = await Promise.all([
      getActiveMode(),
      showAdapterWattage && powerSource === PowerSource.AC ? getAdapterWatts() : undefined,
    ]);

    return {
      adapterWatts,
      batteryPercentage: charge === undefined ? undefined : Number(charge),
      powerSource,
      mode,
    };
  },

  async getPowerSource() {
    return parsePowerSource(await readPmset("-g", "batt"));
  },

  getActiveMode,

  async getProfiles() {
    const settings = await readPmset("-g", "custom");
    return {
      [PowerSource.AC]: parsePowerMode(findProfile(settings, powerSourceHeadings[PowerSource.AC])),
      [PowerSource.Battery]: parsePowerMode(findProfile(settings, powerSourceHeadings[PowerSource.Battery])),
    };
  },

  async getSupportedModes(source) {
    const capabilities = await readPmset("-g", "cap");
    const profile = findProfile(capabilities, `Capabilities for ${powerSourceHeadings[source]}`);
    const modes = [PowerMode.Automatic];
    if (/^[ \t]+lowpowermode[ \t]*$/m.test(profile)) modes.push(PowerMode.Low);
    if (/^[ \t]+highpowermode[ \t]*$/m.test(profile)) modes.push(PowerMode.High);
    return modes;
  },

  setMode(mode, target) {
    return writePmset(targetFlags[target], "powermode", powerModeValues[mode]);
  },
};
