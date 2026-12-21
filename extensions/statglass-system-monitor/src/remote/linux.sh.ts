// Generates the POSIX sh collector script piped to `ssh host /bin/sh -s` for Linux machines. Pure.

const clampInt = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return min;
  const n = Math.trunc(value);
  if (n < min) return min;
  if (n > max) return max;
  return n;
};

const BUSIEST_ROWS = `  # The busiest and the biggest. The first frame has nothing to compare with, so it goes by total time.
  tab=$(printf '\\t')
  by=4
  [ "$i" -eq 0 ] && by=3
  { printf '%s\\n' "$rows" | sort -t "$tab" -k "$by,$by"nr | head -n 30; printf '%s\\n' "$rows" | sort -t "$tab" -k 6,6nr | head -n 20; } | sort -u`;
const ALL_ROWS = `  printf '%s\\n' "$rows" | sed -n 1,2000p`;

/** Build a strict POSIX sh script that emits `ticks` frames spaced `intervalSec` seconds apart. */
export function linuxScript(opts: {
  ticks: number;
  intervalSec: number;
  /** Every process, for the Processes screen. Otherwise only the busiest and the biggest are sent. */
  allProcesses?: boolean;
}): string {
  const ticks = clampInt(opts.ticks, 1, 600);
  const intervalSec = clampInt(opts.intervalSec, 1, 60);

  return `LC_ALL=C
export LC_ALL
PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export PATH

# A dead network drive hangs df, and a bad driver hangs nvidia-smi. Neither may stop the loop.
limit=
if command -v timeout >/dev/null 2>&1; then
  limit="timeout 3"
fi

users() { :; }
if ps -eo pid=,user:32= >/dev/null 2>&1; then
  users() { ps -eo pid=,user:32= 2>/dev/null; }
elif ps -o pid,user >/dev/null 2>&1; then
  users() { ps -o pid,user 2>/dev/null | sed 1d; }
fi
prev=

df_cmd="df -kP"
df_has_type=0
if $limit df -PTk / >/dev/null 2>&1; then
  df_cmd="df -PTk"
  df_has_type=1
fi

has_nvidia=0
if command -v nvidia-smi >/dev/null 2>&1; then
  has_nvidia=1
fi

has_docker=0
if command -v docker >/dev/null 2>&1; then
  has_docker=1
fi

i=0
while [ "$i" -lt ${ticks} ]; do
  slow=0
  if [ $((i % 10)) -eq 0 ]; then
    slow=1
  fi

  printf '@@frame %d\\n' "$i" || exit 0

  printf '@clock\\n' || exit 0
  cat /proc/uptime 2>/dev/null

  if [ "$slow" -eq 1 ]; then
    printf '@os\\n' || exit 0
    cat /etc/os-release 2>/dev/null || cat /usr/lib/os-release 2>/dev/null
    uname -srm 2>/dev/null | sed 's/^/uname=/'
    (hostname 2>/dev/null || cat /proc/sys/kernel/hostname 2>/dev/null) | sed 's/^/host=/'
    v=$(getconf CLK_TCK 2>/dev/null) && [ -n "$v" ] && printf 'clktck=%s\\n' "$v"
    v=$(getconf PAGESIZE 2>/dev/null)
    [ -n "$v" ] || v=$(awk '/^KernelPageSize/ { print $2 * 1024; exit }' /proc/self/smaps 2>/dev/null)
    [ -n "$v" ] && printf 'pagesize=%s\\n' "$v"
    sed -n '/^btime /p' /proc/stat 2>/dev/null

    printf '@cpuinfo\\n' || exit 0
    awk -F: '/^(model name|cpu model|Hardware|Model|Processor)[ \\t]*:/ { print; if ($1 ~ /^model name/) exit }' /proc/cpuinfo 2>/dev/null
    if [ -r /proc/device-tree/model ]; then
      printf 'dtmodel='
      tr -d '\\000' </proc/device-tree/model 2>/dev/null
      printf '\\n'
    fi
    if [ -r /sys/class/dmi/id/product_name ]; then
      printf 'product='
      tr -d '\\000' </sys/class/dmi/id/product_name 2>/dev/null
      printf '\\n'
    fi
  fi

  printf '@cpu\\n' || exit 0
  sed -n '/^cpu/p' /proc/stat 2>/dev/null

  printf '@load\\n' || exit 0
  cat /proc/loadavg 2>/dev/null

  printf '@mem\\n' || exit 0
  cat /proc/meminfo 2>/dev/null

  if [ -r /proc/pressure/memory ]; then
    printf '@psi\\n' || exit 0
    cat /proc/pressure/memory 2>/dev/null
  fi

  printf '@df\\n' || exit 0
  $limit $df_cmd 2>/dev/null
  printf '@mounts\\n' || exit 0
  if [ "$df_has_type" -eq 0 ]; then
    cat /proc/mounts 2>/dev/null
  else
    # df already names each file system; only read-only mounts add anything.
    grep -E '^[^ ]+ [^ ]+ [^ ]+ ro[ ,]' /proc/mounts 2>/dev/null
  fi

  printf '@disk\\n' || exit 0
  cat /proc/diskstats 2>/dev/null

  printf '@net\\n' || exit 0
  cat /proc/net/dev 2>/dev/null

  printf '@temp\\n' || exit 0
  found_temp=0
  for d in /sys/class/hwmon/hwmon*; do
    [ -d "$d" ] || continue
    hname=""
    [ -r "$d/name" ] && IFS= read -r hname < "$d/name" 2>/dev/null
    [ -n "$hname" ] || hname=\${d##*/}
    for f in "$d"/temp*_input; do
      [ -r "$f" ] || continue
      val=""
      IFS= read -r val < "$f" 2>/dev/null
      [ -n "$val" ] || continue
      base=\${f%_input}
      lbl=""
      [ -r "\${base}_label" ] && IFS= read -r lbl < "\${base}_label" 2>/dev/null
      id=\${base##*/}
      printf 'hwmon\\t%s\\t%s\\t%s\\t%s\\n' "$hname" "$id" "$lbl" "$val"
      found_temp=1
    done
  done
  if [ "$found_temp" -eq 0 ]; then
    for d in /sys/class/thermal/thermal_zone*; do
      [ -d "$d" ] || continue
      [ -r "$d/temp" ] || continue
      val=""
      IFS= read -r val < "$d/temp" 2>/dev/null
      [ -n "$val" ] || continue
      ttype=""
      [ -r "$d/type" ] && IFS= read -r ttype < "$d/type" 2>/dev/null
      printf 'thermal\\t%s\\t%s\\t\\t%s\\n' "\${d##*/}" "$ttype" "$val"
    done
  fi

  printf '@fan\\n' || exit 0
  for d in /sys/class/hwmon/hwmon*; do
    [ -d "$d" ] || continue
    hname=""
    [ -r "$d/name" ] && IFS= read -r hname < "$d/name" 2>/dev/null
    [ -n "$hname" ] || hname=\${d##*/}
    for f in "$d"/fan*_input; do
      [ -r "$f" ] || continue
      val=""
      IFS= read -r val < "$f" 2>/dev/null
      [ -n "$val" ] || continue
      base=\${f%_input}
      lbl=""
      fmin=""
      fmax=""
      [ -r "\${base}_label" ] && IFS= read -r lbl < "\${base}_label" 2>/dev/null
      [ -r "\${base}_min" ] && IFS= read -r fmin < "\${base}_min" 2>/dev/null
      [ -r "\${base}_max" ] && IFS= read -r fmax < "\${base}_max" 2>/dev/null
      id=\${base##*/}
      printf 'fan\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$hname" "$id" "$lbl" "$val" "$fmin" "$fmax"
    done
  done

  printf '@power\\n' || exit 0
  for d in /sys/class/power_supply/*; do
    [ -r "$d/uevent" ] || continue
    printf 'dev=%s\\n' "\${d##*/}"
    cat "$d/uevent" 2>/dev/null
  done

  printf '@freq\\n' || exit 0
  for f in /sys/devices/system/cpu/cpu[0-9]*/cpufreq/scaling_cur_freq; do
    [ -r "$f" ] || continue
    val=""
    IFS= read -r val < "$f" 2>/dev/null
    [ -n "$val" ] && printf '%s\\n' "$val"
  done

  printf '@gpu\\n' || exit 0
  if [ "$has_nvidia" -eq 1 ]; then
    $limit nvidia-smi --query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw,clocks.gr --format=csv,noheader,nounits 2>/dev/null | sed 's/^/nv: /'
  fi
  for d in /sys/class/drm/card[0-9]*/device; do
    case "$d" in *-*) continue ;; esac
    [ -r "$d/gpu_busy_percent" ] || [ -r "$d/mem_info_vram_total" ] || continue
    printf 'drm=%s\\n' "$d"
    if [ "$slow" -eq 1 ] && [ -r "$d/product_name" ]; then
      val=""
      IFS= read -r val < "$d/product_name" 2>/dev/null
      [ -n "$val" ] && printf 'name=%s\\n' "$val"
    fi
    for k in gpu_busy_percent mem_info_vram_used mem_info_vram_total; do
      if [ -r "$d/$k" ]; then
        val=""
        IFS= read -r val < "$d/$k" 2>/dev/null
        [ -n "$val" ] && printf '%s=%s\\n' "$k" "$val"
      fi
    done
    for hd in "$d"/hwmon/hwmon*; do
      [ -d "$hd" ] || continue
      for k in temp1_input power1_average power1_input freq1_input; do
        if [ -r "$hd/$k" ]; then
          val=""
          IFS= read -r val < "$hd/$k" 2>/dev/null
          [ -n "$val" ] && printf '%s=%s\\n' "$k" "$val"
        fi
      done
      break
    done
  done

  printf '@ps\\n' || exit 0
  now=$(cat /proc/[0-9]*/stat 2>/dev/null | awk '{
    i = index($0, "("); j = length($0)
    while (j > i && substr($0, j, 1) != ")") j--
    if (i > 0 && j > i) { split(substr($0, j + 2), a, " "); print substr($0, 1, i - 2), a[2], a[12] + a[13], a[20], a[22], substr($0, i + 1, j - i - 1) }
  }')
  rows=$({ users; echo =prev; printf '%s\\n' "$prev"; echo =now; printf '%s\\n' "$now"; } | awk -v self="$$" '
    $0 == "=prev" { part = 1; next }
    $0 == "=now" { part = 2; next }
    part == 0 { user[$1] = $2; next }
    part == 1 { if (NF > 5) { seen = 1; ticks[$1] = $3; start[$1] = $4 } next }
    NF > 5 {
      parent[$1] = $2
      used = "-"
      if (seen) used = ($1 in ticks && start[$1] == $4) ? $3 - ticks[$1] : $3
      name = $6
      for (k = 7; k <= NF; k++) name = name " " $k
      row[$1] = sprintf("%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s", $1, $2, $3, used, $4, $5, ($1 in user ? user[$1] : "-"), name)
    }
    # Leave out this script and everything it started, so the monitor does not report itself.
    END {
      for (id in row) {
        up = id
        for (hops = 0; hops < 6 && up in parent && up != self; hops++) up = parent[up]
        if (up != self) print row[id]
      }
    }')
  prev=$now
${opts.allProcesses ? ALL_ROWS : BUSIEST_ROWS}

  # Only with a time limit: a stuck Docker daemon never answers.
  if [ "$slow" -eq 1 ] && [ "$has_docker" -eq 1 ] && [ -n "$limit" ]; then
    printf '@containers\\n' || exit 0
    $limit docker ps -a --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}' 2>/dev/null
    printf 'rc=%d\\n' "$?"
  fi

  printf '@@end\\n' || exit 0
  i=$((i + 1))
  [ "$i" -lt ${ticks} ] || break
  sleep ${intervalSec}
done
`;
}
