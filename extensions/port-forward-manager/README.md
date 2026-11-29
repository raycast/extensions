# Port Forward Manager (Raycast)

Menubar extension to manage multiple SSH port-forward tunnels in parallel.

## Features
- Menubar dropdown showing each tunnel's status (running / connecting / reconnecting / failed / stopped).
- Per tunnel: name, host (`user@host`), multiple local/remote port mappings with an independent `-L` or `-R` direction, **dedicated SSH key** (FilePicker), enable/disable toggle.
- SSH runs in the background via `child_process.spawn` (detached); disabling kills the exact PID/process group.
- Auto-reconnect: up to **10 attempts** with backoff (2s→60s); after 10 it stops and shows a toast/HUD notification.
- Orphan cleanup: on extension relaunch the pidfile (`environment.supportPath/pforward-pids.json`) is reconciled — live tunnels are re-adopted, dead pids are cleared, leftover processes of disabled tunnels are killed.
- Direction labels reflect what you see: `-L` exposes the server's service on this machine (open localhost); `-R` exposes this machine's service on the server (open the port on the server).

## Screenshots

![Menu-bar dropdown — live tunnels with status, quick actions](media/menu-bar.png)

![Editing a tunnel — multiple port mappings, each with its own direction](media/edit-tunnel.png)

![Add Tunnel — stacked port mappings before saving](media/add-tunnel.png)

![Tunnel actions — Test Connection, port-mapping edits, delete](media/tunnel-actions.png)

## SSH flags (fixed)
`-i <key> -N -T -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes`

## Dev
```bash
npm install
npm run dev        # ray develop
npm run lint
npx tsc --noEmit
npm run build
```

## Example: Chrome DevTools
Tunnel `-L 9222:localhost:9222` to a server running Chrome with `--remote-debugging-port=9222`,
then open `http://localhost:9222` on the local machine.
