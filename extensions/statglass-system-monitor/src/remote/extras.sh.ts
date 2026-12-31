// Short scripts for readings that change slowly or matter only while one pane is open: the network a machine is on, its
// charger, its open ports and its services. The same fixed text runs on this Mac (`/bin/sh -s`) and over SSH, so both go
// through one parser. Nothing the user typed is ever put into them. Pure.

export type Engine = "docker" | "podman";
export const ENGINES: readonly Engine[] = ["docker", "podman"];
/** The fields of one line, separated by `@@`, which no name, image or status contains. */
const PS_FORMAT = "{{.ID}}@@{{.Names}}@@{{.Image}}@@{{.State}}@@{{.Status}}";
const STATS_FORMAT = "{{.ID}}@@{{.Name}}@@{{.CPUPerc}}@@{{.MemUsage}}@@{{.MemPerc}}@@{{.NetIO}}";
/** IDs are hex, the only thing about a container that is ever put into a command. */
export const isContainerId = (id: string) => /^[0-9a-f]{12,64}$/.test(id);

export type ExtraKind = "network" | "power" | "ports" | "services" | "containers";

/** Asks CoreWLAN for the signal without the network's name, which would need Location access. About 50 ms. */
const WIFI_JS =
  'ObjC.import("CoreWLAN");var i=$.CWWiFiClient.sharedWiFiClient.interface;var o={};' +
  "if(!i.isNil()){var c=i.wlanChannel;o={iface:i.interfaceName.js,on:i.powerOn,rssi:Number(i.rssiValue)," +
  "noise:Number(i.noiseMeasurement),rate:Number(i.transmitRate),mode:Number(i.activePHYMode)};" +
  "if(!c.isNil()){o.channel=Number(c.channelNumber);o.band=Number(c.channelBand);o.width=Number(c.channelWidth)}}" +
  "JSON.stringify(o)";

const NETWORK = {
  mac: `iface=$(route -n get default 2>/dev/null | awk '/interface:/{print $2}')
section route; route -n get default 2>/dev/null
section addr; [ -n "$iface" ] && ifconfig "$iface" 2>/dev/null
# Only the first part: the rest repeats the same servers for each network.
section dns; scutil --dns 2>/dev/null | sed '/^DNS configuration (for scoped/,$d'
section wifi; osascript -l JavaScript -e '${WIFI_JS}' 2>/dev/null`,
  linux: `section route; ip route show default 2>/dev/null
section addr; ip -o addr show 2>/dev/null
section dns; grep -E '^nameserver' /etc/resolv.conf 2>/dev/null
# systemd-resolved hides the real servers behind its own address.
if grep -q '^nameserver 127\\.0\\.0\\.53' /etc/resolv.conf 2>/dev/null; then section resolved; resolvectl dns 2>/dev/null; fi
section wifi; cat /proc/net/wireless 2>/dev/null
section iw
for d in /sys/class/net/*/wireless; do
  [ -d "$d" ] || continue
  n=$(basename "$(dirname "$d")")
  command -v iw >/dev/null 2>&1 && iw dev "$n" link 2>/dev/null
done`,
};

const POWER = {
  // `top` needs two rounds to measure, so this takes about 1.5 s. Its own row is left out by the parser.
  mac: `section battery
ioreg -r -d 1 -w 0 -c AppleSmartBattery | grep -E '"(ExternalConnected|IsCharging|FullyCharged|AdapterDetails|PowerTelemetryData)"'
section ports
ioreg -r -d 1 -w 0 -c IOPortFeaturePowerSource | grep -E '"(Description|WinningPowerSourceOption)"'
section pmset; pmset -g 2>/dev/null | grep -i lowpowermode
section therm; pmset -g therm 2>/dev/null
section top
top -o power -l 2 -n 9 -stats pid,command,power 2>/dev/null`,
  linux: `section supply
for d in /sys/class/power_supply/*; do
  [ -r "$d/uevent" ] || continue
  printf '@@supply %s\\n' "$(basename "$d")"
  cat "$d/uevent" 2>/dev/null
done
section governor; cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null
section profile; cat /sys/firmware/acpi/platform_profile 2>/dev/null
section throttle
cat /sys/devices/system/cpu/cpu*/thermal_throttle/core_throttle_count 2>/dev/null | awk '{ s += $1; n++ } END { if (n) print s }'`,
};

const PORTS = {
  // Unlike lsof, netstat names the owner of every port, whoever runs it.
  // Over SSH some Macs show netstat no sockets at all (seen on macOS 27.2). lsof then lists the user's own.
  mac: `tcp=$(netstat -anv -p tcp 2>/dev/null | grep LISTEN)
section tcp; printf '%s\\n' "$tcp"
section udp; netstat -anv -p udp 2>/dev/null
if [ -z "$tcp" ]; then section lsof; lsof -nP -FpcPn -iTCP -sTCP:LISTEN -iUDP 2>/dev/null; fi
# The system's own programs, by where they live or by a system user, so they are never offered for ending.
section system
ps -axo pid=,uid=,comm= 2>/dev/null | awk '$2 < 500 || $3 ~ /^\\/(System|usr\\/libexec|usr\\/sbin|sbin|Library\\/Apple)\\// {print $1}' | tr '\\n' ' '`,
  // Without root, ss leaves out the owners of other users' ports.
  linux: `section uid; id -u
if command -v ss >/dev/null 2>&1; then section ss; ss -tulnp 2>/dev/null
else section netstat; netstat -tulnp 2>/dev/null || netstat -tuln 2>/dev/null; fi
section system
ps -eo pid=,uid= 2>/dev/null | awk '$2 < 1000 {print $1}' | tr '\\n' ' '`,
};

const SERVICES = {
  // The services of the user who runs it. Those of the system need root.
  mac: `section launchctl; launchctl list 2>/dev/null`,
  linux: `if command -v systemctl >/dev/null 2>&1; then
section systemd; systemctl list-units --type=service --all --no-pager --plain --no-legend 2>/dev/null
fi`,
};

/**
 * Docker or Podman, whichever answers first. A stuck daemon makes the CLI wait forever, and macOS has no \`timeout\`, so
 * each call is ended after 8 s. \`stats\` measures for about two seconds.
 */
const ENGINE_PATH = `PATH=$PATH:/opt/homebrew/bin:$HOME/.docker/bin:$HOME/.orbstack/bin:/Applications/Docker.app/Contents/Resources/bin
limit() { "$@" & p=$!; ( sleep \${LIMIT:-8}; kill $p ) >/dev/null 2>&1 & w=$!; wait $p; s=$?; kill $w >/dev/null 2>&1; return $s; }`;
const CONTAINERS_SH = `${ENGINE_PATH}
for c in docker podman; do
  command -v $c >/dev/null 2>&1 || continue
  section "ps-$c"
  out=$(limit $c ps -a --no-trunc --format '${PS_FORMAT}' 2>&1); s=$?
  printf '%s\\n@@exit %s\\n' "$out" "$s"
  if [ "$s" = 0 ]; then section "stats-$c"; limit $c stats --no-stream --no-trunc --format '${STATS_FORMAT}' 2>/dev/null; break; fi
done`;
const CONTAINERS = { mac: CONTAINERS_SH, linux: CONTAINERS_SH };

const PARTS: Record<ExtraKind, { mac: string; linux: string }> = {
  network: NETWORK,
  power: POWER,
  ports: PORTS,
  services: SERVICES,
  containers: CONTAINERS,
};

/** Every section starts with a line of its own, and `@@done` says the script got to the end. */
export function extraScript(kind: ExtraKind): string {
  const { mac, linux } = PARTS[kind];
  return `LC_ALL=C
export LC_ALL
PATH=/usr/sbin:/usr/bin:/sbin:/bin:/usr/local/bin:$PATH
section() { printf '\\n@@s %s\\n' "$1"; }
sys=$(uname -s)
printf '@@extras ${kind} %s\\n' "$sys"
if [ "$sys" = Darwin ]; then
${mac}
else
${linux}
fi
printf '\\n@@done\\n'
`;
}

export type ExtraOutput = { system: string; sections: Map<string, string>; complete: boolean };

/** Undefined when the output is not from one of these scripts at all. */
export function splitExtra(stdout: string, kind: ExtraKind): ExtraOutput | undefined {
  const lines = stdout.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`@@extras ${kind} `));
  if (start < 0) return undefined;
  const system = lines[start].slice(`@@extras ${kind} `.length).trim();
  const sections = new Map<string, string>();
  let name: string | undefined;
  let body: string[] = [];
  let complete = false;
  const close = () => {
    if (name !== undefined) sections.set(name, body.join("\n").trim());
  };
  for (const line of lines.slice(start + 1)) {
    if (line === "@@done") {
      complete = true;
      break;
    }
    const m = /^@@s (\S+)$/.exec(line);
    if (m) {
      close();
      name = m[1];
      body = [];
    } else if (name !== undefined) body.push(line);
  }
  close();
  return { system, sections, complete };
}

export type ContainerVerb = "start" | "stop" | "restart" | "logs";

/**
 * One container action. Only a fixed engine and verb and a hex ID go into it, so nothing else can be run. Ends with
 * `@@exit` and the code, which SSH would not pass on.
 */
export function containerScript(engine: Engine, verb: ContainerVerb, id: string): string {
  if (!ENGINES.includes(engine) || !isContainerId(id)) throw new Error("Not a container");
  const command = verb === "logs" ? `logs --tail 200 ${id}` : `${verb} ${id}`;
  return `LC_ALL=C
export LC_ALL
PATH=/usr/sbin:/usr/bin:/sbin:/bin:/usr/local/bin:$PATH
# Stopping waits up to 10 s for the program to quit.
LIMIT=${verb === "logs" ? 8 : 25}
${ENGINE_PATH}
limit ${engine} ${command} 2>&1
printf '\\n@@exit %s\\n' "$?"
`;
}

/** The output, and whether the engine said it worked. */
export function containerResult(stdout: string): { ok: boolean; text: string } {
  const m = /\n?@@exit (\d+)\s*$/.exec(stdout);
  return { ok: !!m && m[1] === "0", text: (m ? stdout.slice(0, m.index) : stdout).trim() };
}
