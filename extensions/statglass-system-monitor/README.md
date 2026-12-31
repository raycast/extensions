# Statglass

Is something wrong, and what is causing it? Statglass answers in a couple of seconds, for the Mac in front of you and
the machines you look after over SSH.

- **Every machine in one place.** If `ssh name` works, Statglass can watch it. Nothing gets installed there, and there
  is no account or agent.
- **The worst problem first.** The overview says what needs attention and which process is behind it.
- **Live now, history later.** Charts move every second. A background check keeps a week of history and alerts you when
  something stays wrong.
- **Deep on Macs.** GPU load, power in watts, clock speeds, sensors and disk health.

## Commands

- **Dashboard:** CPU, GPU, memory, disk, network, power and sensors with live charts. Optional rows for ping, ports,
  services, Docker and Podman containers, websites and Bluetooth batteries.
- **Machines:** every machine's state at a glance. Adds machines from your `~/.ssh/config` and your Tailscale network.
- **Processes:** search and sort by CPU, memory, GPU or disk, here or on any machine, and end one after a confirmation.
- **Check for Problems:** run it once to start a check every minute. It keeps the history and sends the alerts. Turn it
  off from History in the Dashboard.
- **World Clock:** the time in the cities you pick.
- **Widgets:** Live Stats (four charts of one machine) and Machines.

## Remote machines

Statglass uses your Mac's own `ssh`, your `~/.ssh/config` and your keys. A machine must accept key login without a
prompt. Linux and macOS machines are read with their built-in commands. On a remote Mac, **Install Helper** adds GPU,
power and disk details; it is installed only when you ask, and removed the same way.

## Privacy

No account and no analytics. Statglass contacts only what you point it at: your machines, the websites you add, and the
ping host (1.1.1.1 unless you change it) while the Ping row is open. The public IP lookup stays off until you pick a
service. It never asks for or stores a password or key.

## Credits

Parts of the Swift helper are ported from [Stats](https://github.com/exelban/stats). The power fallback on macOS 27
follows [mactop](https://github.com/metaspartan/mactop). The charts use outlines of
[Space Grotesk](https://github.com/floriankarsten/space-grotesk). Source and issues:
[github.com/cyberShaw/statglass](https://github.com/cyberShaw/statglass). If it helps you, you can
[sponsor it](https://github.com/sponsors/cyberShaw) or [buy me a coffee](https://buymeacoffee.com/cybershaw).
