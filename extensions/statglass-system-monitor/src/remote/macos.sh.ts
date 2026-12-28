// POSIX sh collector script for macOS (local fallback and remote SSH).
// Uses only built-in commands and no sudo.

export type MacosScriptOptions = {
  ticks: number;
  intervalSec: number;
  /** Every process, for the Processes screen. Otherwise only the busiest and the biggest are sent. */
  allProcesses?: boolean;
};

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Builds the POSIX sh collector script for macOS.
 * `ticks` is clamped to 1..600 and `intervalSec` to 1..60; no other input is interpolated.
 */
export function macosScript(opts: MacosScriptOptions): string {
  const ticks = clampInt(opts.ticks, 1, 600);
  // iostat needs a full second for its reading, so that second is part of the interval.
  const sleepSec = clampInt(opts.intervalSec, 1, 60) - 1;

  // `iostat | { everything else; tail; }` runs both sides at once, and the reading is picked up at the end. That needs no
  // temporary file, so watching a machine changes nothing on it. Every command gets /dev/null as input, because this
  // script itself arrives on stdin.
  // Disk uses `ioreg -r -l -d 2` so each IOBlockStorageDriver comes with its media's name and "BSD Name".
  return [
    "export LC_ALL=C PATH=/usr/bin:/bin:/usr/sbin:/sbin",
    "collect() {",
    "  printf '@@frame %d\\n' \"$i\" || return 1",
    "  printf '@clock\\n'",
    "  perl -MTime::HiRes=time -e 'printf \"%.0f\\n\", time*1000'",
    "  if [ $((i % 10)) -eq 0 ]; then",
    "    printf '@os\\n'",
    "    sw_vers",
    "    sysctl kern.boottime machdep.cpu.brand_string hw.model hw.memsize hw.ncpu 2>/dev/null",
    "    sysctl hw.nperflevels hw.perflevel0.name hw.perflevel0.logicalcpu hw.perflevel1.name hw.perflevel1.logicalcpu hw.perflevel2.name hw.perflevel2.logicalcpu 2>/dev/null",
    "    uname -mr",
    "    hostname",
    "  fi",
    "  printf '@load\\n'",
    "  sysctl -n vm.loadavg 2>/dev/null",
    "  printf '@mem\\n'",
    "  vm_stat | grep -Ei 'page size|wired|purgeable|file-backed|anonymous|compressor'",
    "  sysctl hw.memsize kern.memorystatus_vm_pressure_level kern.memorystatus_level vm.swapusage 2>/dev/null",
    "  printf '@df\\n'",
    "  df -kP | sed 's/   */ /g'",
    // Read-only volumes, such as most mounted disk images: full by design, so never a problem.
    "  printf '@readonly\\n'",
    "  mount | grep 'read-only'",
    "  printf '@disk\\n'",
    '  ioreg -r -l -d 2 -w 0 -c IOBlockStorageDriver | grep -E \'\\+-o |"Statistics"|"BSD Name"\'',
    "  printf '@net\\n'",
    "  netstat -ibn | grep '<Link#' | sed 's/   */ /g'",
    "  printf '@gpu\\n'",
    '  ioreg -r -d 1 -w 0 -c IOAccelerator | grep -E \'\\+-o |"PerformanceStatistics"|"model"|"gpu-core-count"\'',
    "  printf '@battery\\n'",
    '  ioreg -r -d 1 -w 0 -c AppleSmartBattery | grep -E \'\\+-o |"BatteryInstalled"|"ExternalConnected"|"IsCharging"|"FullyCharged"|"CurrentCapacity"|"MaxCapacity"|"AppleRawMaxCapacity"|"NominalChargeCapacity"|"DesignCapacity"|"FullChargeCapacity"|"CycleCount"|"Temperature"|"Voltage"|"Amperage"|"InstantAmperage"|"AvgTimeToEmpty"|"AvgTimeToFull"|"TimeRemaining"|"AdapterDetails"|"BatteryData"|"PowerTelemetryData"\'',
    "  printf '@ps\\n'",
    // Leaves out this script and everything it started, so the monitor does not report itself.
    "  rows=$(ps -Aceo pid,ppid,pcpu,rss,user,comm | awk -v self=\"$$\" 'NR > 1 { row[++n] = $0; id[n] = $1; up[$1] = $2 } END { for (k = 1; k <= n; k++) { p = id[k]; for (hops = 0; hops < 6 && p in up && p != self; hops++) p = up[p]; if (p != self) print row[k] } }')",
    opts.allProcesses
      ? "  printf '%s\\n' \"$rows\" | sed -n 1,2000p"
      : "  { printf '%s\\n' \"$rows\" | sort -k 3,3nr | sed -n 1,30p; printf '%s\\n' \"$rows\" | sort -k 4,4nr | sed -n 1,20p; } | sort -u",
    "  printf '@cpu\\n'",
    "}",
    "i=0",
    `while [ "$i" -lt ${ticks} ]; do`,
    "  iostat -n 0 -c 2 -w 1 </dev/null 2>/dev/null | { collect </dev/null && tail -n 1 && printf '@@end\\n'; } || exit 1",
    "  i=$((i + 1))",
    ...(sleepSec > 0 ? [`  [ "$i" -lt ${ticks} ] && sleep ${sleepSec}`] : []),
    "done",
    "",
  ].join("\n");
}
