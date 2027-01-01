// The only place that talks to the Mozilla VPN command line.
//
// Mozilla VPN 2.41's CLI can deadlock in its own logger, mostly when two calls
// overlap, and then never exits. So every call here runs one at a time, has a
// hard timeout, and is killed and retried when it hangs.
//
// Keep this file free of @raycast/api imports so it can be tested in Node.
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const MOZILLA_VPN_APP = '/Applications/Mozilla VPN.app';

export interface VpnStatus {
  /** Raw state reported by the CLI, e.g. "on", "off", "connecting". */
  state: string;
  isActive: boolean;
  isAuthenticated: boolean;
  /** Where traffic leaves the VPN. */
  serverCity: string;
  serverCountry: string;
  serverCountryCode: string;
  /** Where traffic enters the VPN. Only set when multi-hop is on. */
  entry?: { city: string; country: string; countryCode: string };
}

interface ChangeServerOptions {
  /**
   * true connects afterwards, false only saves the choice, and leaving it out
   * reconnects if the VPN was already on.
   */
  connect?: boolean;
  /**
   * A city turns multi-hop on, null turns it off, and leaving it out keeps the
   * current setting.
   */
  entry?: CityLocation | null;
}

export interface CityLocation {
  cityName: string;
  cityCode: string;
  servers: string[];
}

export interface CountryLocation {
  country: string;
  countryCode: string;
  cities: CityLocation[];
}

interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
}

interface ClientOptions {
  binary?: string;
  lockPath?: string;
  readTimeoutMs?: number;
  actionTimeoutMs?: number;
  settleTimeoutMs?: number;
  pollIntervalMs?: number;
}

const MAX_ATTEMPTS = 3;
const LOCK_STALE_MS = 30_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function parseStatus(output: string): VpnStatus {
  const field = (name: string) =>
    output.match(new RegExp(`^${name}:[ \\t]*(.+)$`, 'm'))?.[1].trim();

  const state = field('VPN state') ?? 'unknown';
  // With multi-hop on, the CLI prints "Entry server" and "Exit server" lines
  const exit = (name: string) =>
    field(`Exit server ${name}`) ?? field(`Server ${name}`);
  const entryCity = field('Entry server city');
  return {
    state,
    isActive: state === 'on',
    isAuthenticated: field('User status') !== 'not authenticated',
    serverCity: exit('city') ?? 'Unknown',
    serverCountry: exit('country') ?? 'Unknown',
    serverCountryCode: exit('country code') ?? '',
    entry: entryCity
      ? {
          city: entryCity,
          country: field('Entry server country') ?? 'Unknown',
          countryCode: field('Entry server country code') ?? '',
        }
      : undefined,
  };
}

export function parseServers(output: string): CountryLocation[] {
  const countries: CountryLocation[] = [];
  for (const line of output.split('\n')) {
    const country = line.match(/- Country: (.+) \(code: (.+)\)/);
    const city = line.match(/- City: (.+) \((.+)\)/);
    const server = line.match(/- Server: ([a-z0-9][a-z0-9.-]*)\s*$/i);
    if (country) {
      countries.push({
        country: country[1],
        countryCode: country[2],
        cities: [],
      });
    } else if (city) {
      countries
        .at(-1)
        ?.cities.push({ cityName: city[1], cityCode: city[2], servers: [] });
    } else if (server) {
      countries.at(-1)?.cities.at(-1)?.servers.push(server[1]);
    }
  }
  return countries;
}

/** e.g. "London, UK", or "London, UK via Seattle, WA" with multi-hop on. */
export function describeLocation(status: VpnStatus): string {
  const exit = `${status.serverCity}, ${status.serverCountry}`;
  return status.entry ? `${exit} via ${status.entry.city}` : exit;
}

export function findCity(
  countries: CountryLocation[],
  countryCode: string,
  cityName: string
): CityLocation | undefined {
  return countries
    .find((country) => country.countryCode === countryCode)
    ?.cities.find((city) => city.cityName === cityName);
}

export type StateKind = 'on' | 'off' | 'busy' | 'problem';

export function describeState(state: string): {
  kind: StateKind;
  label: string;
} {
  switch (state) {
    case 'on':
      return { kind: 'on', label: 'Connected' };
    case 'off':
      return { kind: 'off', label: 'Disconnected' };
    case 'connecting':
    case 'confirming':
    case 'initializing':
      return { kind: 'busy', label: 'Connecting…' };
    case 'disconnecting':
      return { kind: 'busy', label: 'Disconnecting…' };
    case 'switching':
      return { kind: 'busy', label: 'Switching Server…' };
    case 'permission-required':
      return { kind: 'problem', label: 'Permission Required' };
    case 'connection-error':
      return { kind: 'problem', label: 'Connection Error' };
    default:
      return { kind: 'problem', label: 'Status Unknown' };
  }
}

export function createVpnClient(options: ClientOptions = {}) {
  const {
    binary = path.join(MOZILLA_VPN_APP, 'Contents/MacOS/Mozilla VPN'),
    lockPath = path.join(os.tmpdir(), 'raycast-mozilla-vpn.lock'),
    readTimeoutMs = 5_000,
    actionTimeoutMs = 20_000,
    settleTimeoutMs = 15_000,
    pollIntervalMs = 1_000,
  } = options;

  // The menu bar and the main window are separate Raycast workers, so an
  // in-memory queue is not enough. mkdir is atomic across all of them.
  async function withLock<T>(task: () => Promise<T>): Promise<T> {
    for (;;) {
      try {
        fs.mkdirSync(lockPath);
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
      const lock = fs.statSync(lockPath, { throwIfNoEntry: false });
      if (lock && Date.now() - lock.mtimeMs > LOCK_STALE_MS) {
        fs.rmSync(lockPath, { recursive: true, force: true });
      } else {
        await sleep(50);
      }
    }
    try {
      return await task();
    } finally {
      fs.rmSync(lockPath, { recursive: true, force: true });
    }
  }

  function run(args: string[], timeout: number): Promise<RunResult> {
    return withLock(
      () =>
        new Promise((resolve, reject) => {
          execFile(
            binary,
            args,
            { timeout, killSignal: 'SIGKILL' },
            (error, stdout, stderr) => {
              if (error && typeof error.code === 'string') {
                // e.g. ENOENT: the CLI never started
                reject(error);
                return;
              }
              resolve({
                stdout,
                stderr,
                exitCode: error ? Number(error.code ?? 1) : 0,
                timedOut: Boolean(error?.killed),
              });
            }
          );
        })
    );
  }

  // Every command we use is safe to repeat, so a hang is simply retried.
  async function runWithRetry(
    args: string[],
    timeout: number,
    isComplete: (stdout: string) => boolean = () => false
  ): Promise<string> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const result = await run(args, timeout);
      // The CLI sometimes hangs on exit, after printing everything we need.
      if (result.timedOut && !isComplete(result.stdout)) continue;
      if (result.timedOut || result.exitCode === 0) return result.stdout;
      const message = (result.stderr.trim() || result.stdout.trim())
        .split('\n')
        .at(-1);
      throw new Error(message || `Mozilla VPN "${args[0]}" command failed`);
    }
    throw new Error(`Mozilla VPN did not respond to "${args[0]}"`);
  }

  let pendingStatus: Promise<VpnStatus> | null = null;

  /** Current status. Simultaneous callers share a single CLI call. */
  function getStatus(): Promise<VpnStatus> {
    pendingStatus ??= runWithRetry(['status'], readTimeoutMs, (stdout) =>
      /^VPN state: \S+\n/m.test(stdout)
    )
      .then(parseStatus)
      .finally(() => {
        pendingStatus = null;
      });
    return pendingStatus;
  }

  async function getServers(): Promise<CountryLocation[]> {
    // Without --cache, 2.41 re-downloads the list and, as a side effect,
    // replaces the user's selected server with a random one.
    const servers = parseServers(
      await runWithRetry(['servers', '--cache'], readTimeoutMs)
    );
    if (servers.length === 0) {
      throw new Error(
        'No servers found. Open the Mozilla VPN app to load them'
      );
    }
    return servers;
  }

  /** Connect or disconnect, and resolve only once the VPN reports that state. */
  async function setActive(active: boolean): Promise<VpnStatus> {
    let commandError: unknown;
    try {
      await runWithRetry([active ? 'activate' : 'deactivate'], actionTimeoutMs);
    } catch (error) {
      // "Already active" also exits with an error, so the status decides.
      commandError = error;
    }

    // "Not on" is not enough for a disconnect: it may still be disconnecting
    const target = active ? 'on' : 'off';
    const deadline = Date.now() + settleTimeoutMs;
    let status = await getStatus();
    while (
      status.state !== target &&
      // After a failed command, only keep waiting if the VPN is mid-change
      (!commandError || describeState(status.state).kind === 'busy') &&
      Date.now() < deadline
    ) {
      await sleep(pollIntervalMs);
      status = await getStatus();
    }
    if (status.state === target) return status;
    throw (
      commandError ??
      new Error(
        `Mozilla VPN is still "${describeState(status.state).label}" after trying to ${active ? 'connect' : 'disconnect'}`
      )
    );
  }

  /** Selecting only an exit server turns multi-hop off, so find the entry. */
  async function currentEntry(status: VpnStatus): Promise<CityLocation | null> {
    if (!status.entry) return null;
    const { countryCode, city } = status.entry;
    const entry = findCity(await getServers(), countryCode, city);
    if (!entry) {
      throw new Error(
        `Your multi-hop entry city, ${city}, is no longer available. Choose another or turn off multi-hop`
      );
    }
    return entry;
  }

  /** Switch to a city. Mozilla VPN picks the actual servers itself. */
  async function changeServer(
    city: CityLocation,
    { connect, entry: newEntry }: ChangeServerOptions = {}
  ): Promise<VpnStatus> {
    const before = await getStatus();
    const entry =
      newEntry === undefined ? await currentEntry(before) : newEntry;
    for (const { cityName, servers } of entry ? [city, entry] : [city]) {
      if (servers.length === 0) {
        throw new Error(`No servers available in ${cityName}`);
      }
    }
    if (entry && city.servers.includes(entry.servers[0])) {
      throw new Error(
        `Multi-hop needs two different cities, and ${city.cityName} is already the entry city`
      );
    }
    const wasActive = before.isActive;

    // The CLI wants a hostname, but only saves which city it belongs to
    const hostnames = (entry ? [city, entry] : [city]).map(
      ({ servers }) => servers[0]
    );
    await runWithRetry(['select', ...hostnames], actionTimeoutMs);
    if (!(connect ?? wasActive)) return getStatus();

    // A connection that is still being made or closed counts as a live tunnel
    const hasTunnel = wasActive || describeState(before.state).kind === 'busy';
    if (!hasTunnel) return setActive(true);

    // "select" does not move an active tunnel and "activate" refuses to run on
    // one, so switching needs a reconnect. Never leave the VPN off silently.
    await setActive(false);
    try {
      return await setActive(true).catch(() => setActive(true));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`VPN is now OFF, could not reconnect: ${reason}`);
    }
  }

  return { getStatus, getServers, setActive, changeServer };
}

export const vpn = createVpnClient();
