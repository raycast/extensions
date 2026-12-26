import { getPreferenceValues, open } from "@raycast/api";
import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type HappDeepLinkAction = "connect" | "disconnect" | "open" | "close" | "routing" | "routing/off";

export interface HappAdapterInfo {
  name: string;
  description: string;
  status: string;
}

export interface HappActiveServer {
  subscriptionId: number | null;
  serverId: number | null;
  name: string | null;
  guid: string | null;
  host: string | null;
  port: number | null;
}

export interface HappSubscriptionMeta {
  id: number;
  title: string;
  serverCount: number | null;
  url: string | null;
}

export interface HappStatus {
  platform: NodeJS.Platform;
  installed: boolean;
  executablePath: string | null;
  appRunning: boolean;
  serviceRunning: boolean;
  coreProcesses: string[];
  tunAdapters: HappAdapterInfo[];
  listeningPorts: number[];
  systemProxyEnabled: boolean;
  systemProxyServer: string | null;
  activeServer: HappActiveServer | null;
  subscriptions: HappSubscriptionMeta[];
  physicalLocalIp: string | null;
  tunActive: boolean;
  connected: boolean;
}

export interface HappPreferences {
  language?: "auto" | "en" | "ru";
  happPath?: string;
  subscriptionUrl?: string;
}

export interface ServerSwitchTarget {
  name: string;
  fallbackName?: string | null;
  host?: string | null;
  port?: number | null;
  serverId?: number | null;
  subscriptionId?: number | null;
  guid?: string | null;
}

const WINDOWS_DEFAULT_PATHS = [
  "C:\\Program Files\\FlyFrogLLC\\Happ\\Happ.exe",
  "C:\\Program Files (x86)\\FlyFrogLLC\\Happ\\Happ.exe",
  ...(process.env.LOCALAPPDATA ? [`${process.env.LOCALAPPDATA}\\Programs\\Happ\\Happ.exe`] : []),
];

const MACOS_DEFAULT_PATHS = [
  "/Applications/Happ.app",
  ...(process.env.HOME ? [`${process.env.HOME}/Applications/Happ.app`] : []),
];

export function getHappPreferences(): HappPreferences {
  return getPreferenceValues<HappPreferences>();
}

function getCustomHappPath(): string | undefined {
  const { happPath } = getHappPreferences();
  const trimmed = happPath?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildDeepLink(action: HappDeepLinkAction): string {
  return `happ://${action}`;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getHappTcpingPath(executablePath: string | null): string | null {
  if (process.platform !== "win32") {
    return null;
  }
  const candidates = [
    ...(executablePath ? [path.join(path.dirname(executablePath), "happ-tcping.exe")] : []),
    "C:\\Program Files\\FlyFrogLLC\\Happ\\happ-tcping.exe",
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

async function execText(command: string, args: string[], timeoutMs = 6000): Promise<string> {
  const { stdout } = await execFileAsync(command, args, {
    timeout: timeoutMs,
    windowsHide: true,
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
  });
  return stdout.trim();
}

function parseHappSubscriptionLog(knownIds: number[], activeSubId: number | null): HappSubscriptionMeta[] {
  const localAppData = process.env.LOCALAPPDATA;
  const logPath = localAppData ? path.join(localAppData, "Happ", "logs", "subscription_log.txt") : null;
  const byId = new Map<number, HappSubscriptionMeta>();

  if (logPath && existsSync(logPath)) {
    try {
      const content = readFileSync(logPath, "utf8");
      let currentSubId: number | null = null;
      for (const line of content.split(/\r?\n/)) {
        const startMatch = line.match(/Subscription #(-?\d+) starting update from:\s*(https?:\/\/\S+)/);
        if (startMatch) {
          currentSubId = Number.parseInt(startMatch[1], 10);
          const url = startMatch[2].trim();
          const prev = byId.get(currentSubId);
          let fallbackTitle = prev?.title ?? `Subscription #${currentSubId}`;
          if (!prev?.title) {
            try {
              fallbackTitle = new URL(url).host;
            } catch {
              // Keep numeric fallback
            }
          }
          byId.set(currentSubId, {
            id: currentSubId,
            title: fallbackTitle,
            serverCount: prev?.serverCount ?? null,
            url,
          });
          continue;
        }

        const titleMatch = line.match(/\[UPDATE\]\[INFO\]\s+(.+?)\s+fetching subscription from\s+\S+/);
        if (titleMatch && currentSubId !== null) {
          const prev = byId.get(currentSubId);
          if (prev) {
            prev.title = titleMatch[1].trim();
          }
          continue;
        }

        const countMatch = line.match(/Subscription #(-?\d+) updated successfully:\s+(\d+) servers/);
        if (countMatch) {
          const sid = Number.parseInt(countMatch[1], 10);
          const cnt = Number.parseInt(countMatch[2], 10);
          const prev = byId.get(sid) ?? {
            id: sid,
            title: `Subscription #${sid}`,
            serverCount: null,
            url: null,
          };
          prev.serverCount = cnt;
          byId.set(sid, prev);
        }
      }
    } catch {
      // Ignore log read errors
    }
  }

  const orderedIds: number[] = [];
  for (const id of knownIds) {
    if (!orderedIds.includes(id)) orderedIds.push(id);
  }
  if (activeSubId !== null && !orderedIds.includes(activeSubId)) {
    orderedIds.unshift(activeSubId);
  }
  if (orderedIds.length === 0) {
    for (const id of byId.keys()) {
      orderedIds.push(id);
    }
  }

  return orderedIds.map((id) => {
    const found = byId.get(id);
    return (
      found ?? {
        id,
        title: `Subscription #${id}`,
        serverCount: null,
        url: null,
      }
    );
  });
}

async function getWindowsStatus(customPath?: string): Promise<HappStatus> {
  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
$appRunning = [bool](Get-Process -Name 'Happ')
$svc = Get-Service -Name 'HappService'
$serviceRunning = ($null -ne $svc -and $svc.Status -eq 'Running')
$coreProcs = @(Get-Process -Name 'xray', 'sing-box', 'tun2proxy-bin')
$coreNames = @($coreProcs | ForEach-Object { $_.ProcessName } | Select-Object -Unique)
$coreIds = @($coreProcs | ForEach-Object { $_.Id })
$ports = @()
if ($coreIds.Count -gt 0) {
  $ports = @(Get-NetTCPConnection -State Listen | Where-Object { $coreIds -contains $_.OwningProcess } | Select-Object -ExpandProperty LocalPort -Unique | Sort-Object)
}
$adapters = @(Get-NetAdapter | Where-Object { $_.Name -match 'happ' -or $_.InterfaceDescription -match 'Happ Tunnel' } | ForEach-Object {
  @{ name = $_.Name; description = $_.InterfaceDescription; status = [string]$_.Status }
})
$inet = Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
$proxyEnabled = ($inet.ProxyEnable -eq 1)
$proxyServer = if ($inet.ProxyServer) { [string]$inet.ProxyServer } else { $null }
$regCmd = (Get-ItemProperty 'Registry::HKEY_CLASSES_ROOT\\happ\\shell\\open\\command').'(default)'
$prefs = Get-ItemProperty 'HKCU:\\Software\\Happ\\OrganizationDefaults\\Preferences'
$subPrefs = Get-ItemProperty 'HKCU:\\Software\\Happ\\OrganizationDefaults\\Preferences\\Subscriptions'
$subIdsRaw = if ($null -ne $subPrefs -and $subPrefs.subsCollapsedSections) { [string]$subPrefs.subsCollapsedSections } else { $null }
$activeServer = $null
if ($null -ne $prefs) {
  $portNum = $null
  if ($prefs.lastServerPort -match '^\\d+$') { $portNum = [int]$prefs.lastServerPort }
  $activeServer = @{
    subscriptionId = if ($null -ne $prefs.lastSubscription) { [int]$prefs.lastSubscription } else { $null }
    serverId = if ($null -ne $prefs.lastServer) { [int]$prefs.lastServer } else { $null }
    name = if ($prefs.lastServerName) { [string]$prefs.lastServerName } else { $null }
    guid = if ($prefs.lastServerGuid) { [string]$prefs.lastServerGuid } else { $null }
    host = if ($prefs.lastServerHost) { [string]$prefs.lastServerHost } else { $null }
    port = $portNum
  }
}
$physRoute = Get-NetRoute -DestinationPrefix '0.0.0.0/0' |
  Where-Object { $_.NextHop -ne '0.0.0.0' -and $_.InterfaceAlias -notmatch 'happ|tun|wintun|sing|xray|Radmin|Hamachi|ZeroTier|Tailscale|vEthernet|WSL|Loopback' } |
  Sort-Object RouteMetric | Select-Object -First 1
$physicalIp = $null
if ($null -ne $physRoute) {
  $physicalIp = (Get-NetIPAddress -InterfaceIndex $physRoute.InterfaceIndex -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notlike '169.254.*' } |
    Select-Object -First 1).IPAddress
}
[PSCustomObject]@{
  appRunning = $appRunning
  serviceRunning = $serviceRunning
  coreProcesses = $coreNames
  tunAdapters = $adapters
  listeningPorts = $ports
  systemProxyEnabled = $proxyEnabled
  systemProxyServer = $proxyServer
  registryCommand = $regCmd
  activeServer = $activeServer
  subIdsRaw = $subIdsRaw
  physicalLocalIp = $physicalIp
} | ConvertTo-Json -Compress -Depth 4
`;

  const raw = await execText("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", psScript]);
  const parsed = raw
    ? (JSON.parse(raw) as {
        appRunning?: boolean;
        serviceRunning?: boolean;
        coreProcesses?: string[] | string;
        tunAdapters?: HappAdapterInfo[] | HappAdapterInfo;
        listeningPorts?: number[] | number;
        systemProxyEnabled?: boolean;
        systemProxyServer?: string | null;
        registryCommand?: string | null;
        activeServer?: HappActiveServer | null;
        subIdsRaw?: string | null;
        physicalLocalIp?: string | null;
      })
    : {};

  const coreProcesses = Array.isArray(parsed.coreProcesses)
    ? parsed.coreProcesses
    : parsed.coreProcesses
      ? [parsed.coreProcesses]
      : [];
  const tunAdapters = Array.isArray(parsed.tunAdapters)
    ? parsed.tunAdapters
    : parsed.tunAdapters
      ? [parsed.tunAdapters]
      : [];
  const listeningPorts = Array.isArray(parsed.listeningPorts)
    ? parsed.listeningPorts
    : typeof parsed.listeningPorts === "number"
      ? [parsed.listeningPorts]
      : [];

  let executablePath: string | null = null;
  if (customPath && existsSync(customPath)) {
    executablePath = customPath;
  } else {
    if (parsed.registryCommand) {
      const match = parsed.registryCommand.match(/^"([^"]+)"|^(\S+)/);
      const regExe = match?.[1] ?? match?.[2];
      if (regExe && existsSync(regExe)) {
        executablePath = regExe;
      }
    }
    if (!executablePath) {
      executablePath = WINDOWS_DEFAULT_PATHS.find((candidate) => existsSync(candidate)) ?? null;
    }
  }

  const installed = Boolean(executablePath || parsed.registryCommand || parsed.appRunning || parsed.serviceRunning);
  const tunActive = tunAdapters.some((adapter) => adapter.status.toLowerCase() === "up");
  const connected = coreProcesses.length > 0 || tunActive;

  const activeServer =
    parsed.activeServer && (parsed.activeServer.name || parsed.activeServer.host) ? parsed.activeServer : null;

  let knownSubIds: number[] = [];
  if (parsed.subIdsRaw) {
    try {
      const arr = JSON.parse(parsed.subIdsRaw);
      if (Array.isArray(arr)) {
        knownSubIds = arr.map((x) => Number(x)).filter((n) => Number.isFinite(n));
      }
    } catch {
      // Ignore malformed subsCollapsedSections
    }
  }
  const subscriptions = parseHappSubscriptionLog(knownSubIds, activeServer?.subscriptionId ?? null);

  return {
    platform: "win32",
    installed,
    executablePath,
    appRunning: Boolean(parsed.appRunning),
    serviceRunning: Boolean(parsed.serviceRunning),
    coreProcesses,
    tunAdapters,
    listeningPorts,
    systemProxyEnabled: Boolean(parsed.systemProxyEnabled),
    systemProxyServer: parsed.systemProxyServer ?? null,
    activeServer,
    subscriptions,
    physicalLocalIp: parsed.physicalLocalIp ?? null,
    tunActive,
    connected,
  };
}

async function isMacProcessRunning(processName: string): Promise<boolean> {
  try {
    await execText("pgrep", ["-x", processName], 2000);
    return true;
  } catch {
    return false;
  }
}

async function getMacOSStatus(customPath?: string): Promise<HappStatus> {
  const executablePath =
    (customPath && existsSync(customPath) ? customPath : undefined) ??
    MACOS_DEFAULT_PATHS.find((candidate) => existsSync(candidate)) ??
    null;

  const [appRunning, xrayRunning, singBoxRunning] = await Promise.all([
    isMacProcessRunning("Happ"),
    isMacProcessRunning("xray"),
    isMacProcessRunning("sing-box"),
  ]);

  const coreProcesses: string[] = [];
  if (xrayRunning) coreProcesses.push("xray");
  if (singBoxRunning) coreProcesses.push("sing-box");

  let systemProxyEnabled = false;
  let systemProxyServer: string | null = null;
  try {
    const proxyOut = await execText("scutil", ["--proxy"], 2000);
    const socksEnabled = /SOCKSEnable\s*:\s*1/.test(proxyOut);
    const httpEnabled = /HTTPEnable\s*:\s*1/.test(proxyOut);
    systemProxyEnabled = socksEnabled || httpEnabled;
    const hostMatch = proxyOut.match(/(?:SOCKSProxy|HTTPProxy)\s*:\s*(\S+)/);
    const portMatch = proxyOut.match(/(?:SOCKSPort|HTTPPort)\s*:\s*(\d+)/);
    if (hostMatch && portMatch) {
      systemProxyServer = `${hostMatch[1]}:${portMatch[1]}`;
    }
  } catch {
    // Ignore scutil probe errors
  }

  return {
    platform: "darwin",
    installed: Boolean(executablePath || appRunning),
    executablePath,
    appRunning,
    serviceRunning: false,
    coreProcesses,
    tunAdapters: [],
    listeningPorts: [],
    systemProxyEnabled,
    systemProxyServer,
    activeServer: null,
    subscriptions: [],
    physicalLocalIp: null,
    tunActive: false,
    connected: coreProcesses.length > 0,
  };
}

export async function getHappStatus(): Promise<HappStatus> {
  const customPath = getCustomHappPath();
  if (process.platform === "win32") {
    return getWindowsStatus(customPath);
  }
  if (process.platform === "darwin") {
    return getMacOSStatus(customPath);
  }
  return {
    platform: process.platform,
    installed: false,
    executablePath: null,
    appRunning: false,
    serviceRunning: false,
    coreProcesses: [],
    tunAdapters: [],
    listeningPorts: [],
    systemProxyEnabled: false,
    systemProxyServer: null,
    activeServer: null,
    subscriptions: [],
    physicalLocalIp: null,
    tunActive: false,
    connected: false,
  };
}

function resolveWindowsHappExecutablePath(customPath?: string): string | null {
  if (customPath) {
    return existsSync(customPath) ? customPath : null;
  }
  return WINDOWS_DEFAULT_PATHS.find((candidate) => existsSync(candidate)) ?? null;
}

interface WindowsWindowState {
  running: boolean;
  visible: boolean;
  minimized: boolean;
}

async function getWindowsHappWindowState(): Promise<WindowsWindowState> {
  if (process.platform !== "win32") {
    return { running: false, visible: false, minimized: false };
  }
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$procs = @(Get-Process -Name 'Happ')
if ($procs.Count -eq 0) {
  '{"running":false,"visible":false,"minimized":false}'
  exit 0
}
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class HappWinCheck { [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd); }'
$visible = $false
$minimized = $false
foreach ($p in $procs) {
  $h = $p.MainWindowHandle
  if ($h -ne [IntPtr]::Zero) {
    if ([HappWinCheck]::IsWindowVisible($h)) { $visible = $true }
    if ([HappWinCheck]::IsIconic($h)) { $minimized = $true }
  }
}
[PSCustomObject]@{ running = $true; visible = $visible; minimized = $minimized } | ConvertTo-Json -Compress
`;
  try {
    const raw = await execText("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], 4000);
    return raw ? (JSON.parse(raw) as WindowsWindowState) : { running: false, visible: false, minimized: false };
  } catch {
    return { running: false, visible: false, minimized: false };
  }
}

/**
 * Watches Happ's top-level window on Windows for a short window and keeps it hidden in tray
 * or minimized to taskbar so Raycast VPN actions never pop the Happ GUI open.
 */
async function enforceHappMinimizedOnWindows(mode: "hide" | "minimize", watchMs = 1800): Promise<void> {
  if (process.platform !== "win32") {
    return;
  }
  const cmdShow = mode === "hide" ? 0 : 6; // SW_HIDE = 0, SW_MINIMIZE = 6
  const iterations = Math.max(1, Math.round(watchMs / 120));
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class HappWinMin { [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd); [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow); }'
for ($i = 0; $i -lt ${iterations}; $i++) {
  $procs = @(Get-Process -Name 'Happ')
  foreach ($p in $procs) {
    $h = $p.MainWindowHandle
    if ($h -ne [IntPtr]::Zero -and [HappWinMin]::IsWindowVisible($h)) {
      if (${cmdShow} -eq 0 -or -not [HappWinMin]::IsIconic($h)) {
        [void][HappWinMin]::ShowWindowAsync($h, ${cmdShow})
      }
    }
  }
  Start-Sleep -Milliseconds 120
}
`;
  await execText("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], watchMs + 3000).catch(
    () => undefined,
  );
}

async function sendWindowsDeepLink(deepLink: string, executablePath: string | null): Promise<void> {
  if (executablePath && existsSync(executablePath)) {
    const child = spawn(executablePath, [deepLink], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();
    return;
  }
  await open(deepLink);
}

interface LaunchMinimizedOptions {
  subscriptionId?: number | null;
  connectType: "lastused" | "lowestdelay";
  pingOnOpen?: boolean;
  serverPayload?: {
    serverId: number;
    guid: string;
    name: string;
    host: string;
    port: string;
  };
  timeoutMs?: number;
}

/**
 * Starts Happ Desktop with `--autostart` + `startMinimized` + `subsConnectOnOpen` so it connects
 * silently without opening the Happ window, then restores the user's original registry startup settings.
 */
async function launchHappMinimizedAndConnect(
  executablePath: string,
  options: LaunchMinimizedOptions,
): Promise<HappStatus> {
  const payloadB64 = Buffer.from(
    JSON.stringify({
      subscriptionId: options.subscriptionId ?? null,
      connectType: options.connectType,
      pingOnOpen: Boolean(options.pingOnOpen),
      serverPayload: options.serverPayload ?? null,
    }),
    "utf8",
  ).toString("base64");

  const setupScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$data = ([System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${payloadB64}'))) | ConvertFrom-Json
$prefsPath = 'HKCU:\\Software\\Happ\\OrganizationDefaults\\Preferences'
$advPath = "$prefsPath\\AdvancedSettings"
$subPath = "$prefsPath\\Subscriptions"
if (-not (Test-Path $prefsPath)) { New-Item -Path $prefsPath -Force | Out-Null }
if (-not (Test-Path $advPath)) { New-Item -Path $advPath -Force | Out-Null }
if (-not (Test-Path $subPath)) { New-Item -Path $subPath -Force | Out-Null }

$curAdv = Get-ItemProperty $advPath -ErrorAction SilentlyContinue
$curSub = Get-ItemProperty $subPath -ErrorAction SilentlyContinue
$backup = @{
  hasMin = ($null -ne $curAdv.PSObject.Properties['startMinimized'])
  minVal = if ($null -ne $curAdv) { $curAdv.startMinimized } else { $null }
  hasPing = ($null -ne $curSub.PSObject.Properties['subsPingOnOpen'])
  pingVal = if ($null -ne $curSub) { $curSub.subsPingOnOpen } else { $null }
  hasConn = ($null -ne $curSub.PSObject.Properties['subsConnectOnOpen'])
  connVal = if ($null -ne $curSub) { $curSub.subsConnectOnOpen } else { $null }
  hasType = ($null -ne $curSub.PSObject.Properties['subsConnectTypeOnOpen'])
  typeVal = if ($null -ne $curSub) { $curSub.subsConnectTypeOnOpen } else { $null }
}

if ($null -ne $data.subscriptionId) {
  Set-ItemProperty -Path $prefsPath -Name 'lastSubscription' -Value ([int]$data.subscriptionId) -Type DWord
}
if ($null -ne $data.serverPayload) {
  Set-ItemProperty -Path $prefsPath -Name 'lastServer' -Value ([int]$data.serverPayload.serverId) -Type DWord
  Set-ItemProperty -Path $prefsPath -Name 'lastServerGuid' -Value ([string]$data.serverPayload.guid) -Type String
  Set-ItemProperty -Path $prefsPath -Name 'lastServerName' -Value ([string]$data.serverPayload.name) -Type String
  Set-ItemProperty -Path $prefsPath -Name 'lastServerHost' -Value ([string]$data.serverPayload.host) -Type String
  Set-ItemProperty -Path $prefsPath -Name 'lastServerPort' -Value ([string]$data.serverPayload.port) -Type String
}

Set-ItemProperty -Path $advPath -Name 'startMinimized' -Value 'true' -Type String
if ($data.pingOnOpen) {
  Set-ItemProperty -Path $subPath -Name 'subsPingOnOpen' -Value 'true' -Type String
}
Set-ItemProperty -Path $subPath -Name 'subsConnectOnOpen' -Value 'true' -Type String
Set-ItemProperty -Path $subPath -Name 'subsConnectTypeOnOpen' -Value ([string]$data.connectType) -Type String
$backup | ConvertTo-Json -Compress
`;

  const backupRaw = await execText("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", setupScript], 5000);

  try {
    const child = spawn(executablePath, ["--autostart"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();

    const watcher = enforceHappMinimizedOnWindows("minimize", 2600);
    const totalWait = options.timeoutMs ?? 9000;
    const initialWait = options.connectType === "lastused" ? Math.min(4200, totalWait) : totalWait;
    let status = await waitForConnectionState(true, initialWait, 350);

    // Fallback in case Happ did not auto-connect via subsConnectOnOpen in time
    if (!status.connected && options.connectType === "lastused") {
      await sendWindowsDeepLink(buildDeepLink("connect"), executablePath);
      const fallbackWatch = enforceHappMinimizedOnWindows("minimize", 1800);
      status = await waitForConnectionState(true, Math.max(3000, totalWait - initialWait), 350);
      await fallbackWatch;
    }

    await watcher;
    return status;
  } finally {
    const backupB64 = Buffer.from(backupRaw || "{}", "utf8").toString("base64");
    const restoreScript = `
$b = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${backupB64}')) | ConvertFrom-Json
$advPath = 'HKCU:\\Software\\Happ\\OrganizationDefaults\\Preferences\\AdvancedSettings'
$subPath = 'HKCU:\\Software\\Happ\\OrganizationDefaults\\Preferences\\Subscriptions'
if ($b.hasMin) { Set-ItemProperty -Path $advPath -Name 'startMinimized' -Value ([string]$b.minVal) -Type String } else { Remove-ItemProperty -Path $advPath -Name 'startMinimized' -ErrorAction SilentlyContinue }
if ($b.hasPing) { Set-ItemProperty -Path $subPath -Name 'subsPingOnOpen' -Value ([string]$b.pingVal) -Type String } else { Remove-ItemProperty -Path $subPath -Name 'subsPingOnOpen' -ErrorAction SilentlyContinue }
if ($b.hasConn) { Set-ItemProperty -Path $subPath -Name 'subsConnectOnOpen' -Value ([string]$b.connVal) -Type String } else { Remove-ItemProperty -Path $subPath -Name 'subsConnectOnOpen' -ErrorAction SilentlyContinue }
if ($b.hasType) { Set-ItemProperty -Path $subPath -Name 'subsConnectTypeOnOpen' -Value ([string]$b.typeVal) -Type String } else { Remove-ItemProperty -Path $subPath -Name 'subsConnectTypeOnOpen' -ErrorAction SilentlyContinue }
`;
    await execText("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", restoreScript], 4000).catch(
      () => undefined,
    );
  }
}

export async function triggerHappAction(action: HappDeepLinkAction): Promise<void> {
  const deepLink = buildDeepLink(action);
  const customPath = getCustomHappPath();

  if (customPath && !existsSync(customPath)) {
    throw new Error(`Custom Happ path does not exist: ${customPath}`);
  }

  if (process.platform === "win32") {
    const exePath = resolveWindowsHappExecutablePath(customPath);
    if (action === "open" || action === "close") {
      await sendWindowsDeepLink(deepLink, exePath);
      return;
    }

    const winState = await getWindowsHappWindowState();
    if (!winState.running && action === "connect" && exePath) {
      await launchHappMinimizedAndConnect(exePath, { connectType: "lastused", timeoutMs: 8500 });
      return;
    }

    const minimizeMode: "hide" | "minimize" = winState.running && !winState.visible ? "hide" : "minimize";
    await sendWindowsDeepLink(deepLink, exePath);
    await enforceHappMinimizedOnWindows(minimizeMode, 1600);
    return;
  }

  if (customPath && process.platform === "darwin") {
    await execText("open", ["-a", customPath, deepLink], 5000);
    return;
  }

  await open(deepLink);
}

export async function waitForConnectionState(
  expectedConnected: boolean,
  timeoutMs = 6000,
  intervalMs = 350,
): Promise<HappStatus> {
  const deadline = Date.now() + timeoutMs;
  let latest = await getHappStatus();
  while (latest.connected !== expectedConnected && Date.now() < deadline) {
    await sleep(intervalMs);
    latest = await getHappStatus();
  }
  return latest;
}

async function closeHappCleanly(initial: HappStatus): Promise<void> {
  if (!initial.appRunning && !initial.connected) {
    return;
  }
  await triggerHappAction("close");
  const closeDeadline = Date.now() + 4500;
  let current = await getHappStatus();
  while ((current.appRunning || current.connected) && Date.now() < closeDeadline) {
    await sleep(300);
    current = await getHappStatus();
  }
  if (current.appRunning && process.platform === "win32") {
    await execText(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "Stop-Process -Name 'Happ' -Force -ErrorAction SilentlyContinue"],
      4000,
    );
    await sleep(350);
  }
}

/**
 * Switches Happ Desktop's active subscription & server selection and connects silently (minimized).
 */
export async function switchHappServerAndConnect(target: ServerSwitchTarget): Promise<HappStatus> {
  const initial = await getHappStatus();
  if (!initial.installed) {
    throw new Error("Happ is not installed");
  }

  const sameSubscription =
    !target.subscriptionId ||
    !initial.activeServer?.subscriptionId ||
    target.subscriptionId === initial.activeServer.subscriptionId;

  const activeLower = initial.activeServer?.name?.toLowerCase() ?? "";
  const sameServer =
    sameSubscription &&
    initial.activeServer &&
    ((target.host && initial.activeServer.host?.toLowerCase() === target.host.toLowerCase()) ||
      (!target.host &&
        (activeLower === target.name.toLowerCase() ||
          (Boolean(target.fallbackName) && activeLower === target.fallbackName!.toLowerCase()))));

  if (sameServer) {
    if (!initial.connected) {
      await triggerHappAction("connect");
      return waitForConnectionState(true, 7000);
    }
    return initial;
  }

  if (process.platform !== "win32") {
    throw new Error("Switching servers automatically is currently supported on Windows Happ Desktop.");
  }

  if (!initial.executablePath) {
    throw new Error("Could not locate Happ.exe path.");
  }

  await closeHappCleanly(initial);

  const serverPayload = {
    serverId: target.serverId && target.serverId > 1 && target.guid ? target.serverId : 1,
    guid: target.serverId && target.serverId > 1 && target.guid ? target.guid : "",
    name: target.name,
    host: target.host ?? "",
    port: target.port ? String(target.port) : "",
  };

  const targetSubscriptionId = target.subscriptionId ?? initial.activeServer?.subscriptionId ?? null;
  let result = await launchHappMinimizedAndConnect(initial.executablePath, {
    subscriptionId: targetSubscriptionId,
    connectType: "lastused",
    serverPayload,
    timeoutMs: 9000,
  });

  // If matching by country preset name (no host yet) and primary language didn't match in Happ, retry with alternate language name
  if (
    !target.host &&
    target.fallbackName &&
    target.fallbackName.toLowerCase() !== target.name.toLowerCase() &&
    result.activeServer?.name &&
    !result.activeServer.name.toLowerCase().includes(target.name.toLowerCase())
  ) {
    await closeHappCleanly(result);
    result = await launchHappMinimizedAndConnect(initial.executablePath, {
      subscriptionId: targetSubscriptionId,
      connectType: "lastused",
      serverPayload: {
        ...serverPayload,
        name: target.fallbackName,
      },
      timeoutMs: 9000,
    });
  }

  return result;
}

/**
 * Triggers Happ Desktop's native lowest-delay ping & auto-connect routine across all servers
 * of the target subscription (including HWID-protected subscriptions) while keeping Happ minimized.
 */
export async function autoConnectLowestDelayInHapp(subscriptionId?: number | null): Promise<HappStatus> {
  const initial = await getHappStatus();
  if (!initial.installed || !initial.executablePath || process.platform !== "win32") {
    throw new Error("Happ native lowest-delay auto-connect requires Happ Desktop on Windows.");
  }

  await closeHappCleanly(initial);

  return launchHappMinimizedAndConnect(initial.executablePath, {
    subscriptionId: subscriptionId ?? initial.activeServer?.subscriptionId ?? null,
    connectType: "lowestdelay",
    pingOnOpen: true,
    timeoutMs: 12000,
  });
}
