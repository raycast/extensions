import { randomUUID } from "node:crypto";
import { type Stats, unwatchFile, watchFile } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

// The command and widget run in separate workers. Observe the same socket
// across creation, readiness and removal without spawning Python on every tick.
export function watchSession(supportPath: string, refresh: () => void) {
  const socket = join(supportPath, "session", "control");
  watchFile(socket, { interval: 150, persistent: false }, onChange);

  function onChange(current: Stats, previous: Stats) {
    if (current.nlink || previous.nlink) refresh();
  }
  return () => {
    unwatchFile(socket, onChange);
  };
}

export async function prepareHelper(supportPath: string) {
  await mkdir(supportPath, { recursive: true, mode: 0o700 });
  const target = join(supportPath, "vpn.py");
  const current = await readFile(target, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (current !== source) {
    // Publish a complete file even if two command invocations start together.
    const temporary = join(supportPath, `vpn-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, source, { mode: 0o600, flag: "wx" });
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
  }
  return target;
}

const source = String.raw`import errno
import fcntl
import hashlib
import json
import os
import pty
import re
import select
import shlex
import signal
import socket
import stat
import subprocess
import sys
import termios
import time
from contextlib import contextmanager, suppress
from pathlib import Path
from urllib.parse import urlsplit

# The launcher sets cwd to Raycast's supportPath. Relative socket names
# avoid the macOS sockaddr_un length limit on long support paths.
BASE = Path("session")
CONTROL = BASE / "control"
IDLE_TIMEOUT = 8 * 3600
PREFIXES = ("/opt/homebrew/bin", "/usr/local/bin")


def find(name):
    for prefix in PREFIXES:
        candidate = prefix + "/" + name
        if os.access(candidate, os.X_OK):
            return candidate
    raise RuntimeError("Missing dependency. Run brew install " + name)


def report(msg):
    print(msg, flush=True)


def valid_gateway(value):
    try:
        url = urlsplit(value)
        return (
            value.lower().startswith("https://")
            and url.hostname
            and url.username is None
            and url.port != 0
            and value.isprintable()
            and not re.search(r"[\s\\?#]", value)
        )
    except ValueError:
        return False


class Config:
    """Non-secret connection settings. Login and tunnel use different gateway URLs."""

    def __init__(self, settings):
        self.gateway = settings["gateway"].strip()
        self.username = settings["username"].strip()
        self.group = (settings.get("authGroup") or "").strip()
        port = settings["port"].strip()
        if not re.fullmatch(r"[1-9][0-9]{3,4}", port) or not 1024 <= int(port) <= 65535:
            raise RuntimeError("Set the SOCKS5 port to a number from 1024 to 65535.")
        self.port = int(port)
        if not self.username or not self.username.isprintable() or not self.group.isprintable():
            raise RuntimeError("Check the username and authentication group in preferences.")
        if not valid_gateway(self.gateway):
            raise RuntimeError("Set an HTTPS gateway URL without credentials, query, or fragment.")

        # Check both dependencies before asking the gateway to authenticate.
        self.client = [find("openconnect"), "--protocol=anyconnect"]
        self.proxy = find("ocproxy")

    @property
    def script(self):
        return f"{self.proxy} -D {self.port}"

    def login_command(self):
        args = [*self.client, "--authenticate", f"--user={self.username}"]
        if self.group:
            args.append(f"--authgroup={self.group}")
        return [*args, self.gateway]

    def tunnel_command(self, session):
        url = session["CONNECT_URL"]
        if not valid_gateway(url):
            raise RuntimeError("Invalid VPN connection URL.")
        if not session["COOKIE"] or not session["COOKIE"].isprintable():
            raise RuntimeError("Invalid VPN session.")
        args = [
            *self.client,
            "--non-inter",
            "--cookie-on-stdin",
            "--script-tun",
            "--script",
            self.script,
        ]
        for field, option in (("RESOLVE", "--resolve"), ("FINGERPRINT", "--servercert")):
            if session.get(field):
                args.append(f"{option}={session[field]}")
        return [*args, url]


def next_prompt(window, phase):
    if not re.search(rb"(?:^|\n)(?:Password|Response):[ \t]*\Z", window):
        return False
    expected = b"Password:" if phase == 0 else b"Response:"
    if phase > 1 or window.split(b"\n")[-1].strip() != expected:
        raise RuntimeError("Unexpected authentication prompt. Check your login settings.")
    return True


def stop_process(proc, sig=signal.SIGINT):
    if proc is not None and proc.poll() is None:
        proc.send_signal(sig)
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
            return False
    return proc is not None and proc.returncode == 0


def authenticate(config, credentials, control):
    # Keep machine-readable output separate from interactive prompts. Never eval it.
    master, slave = pty.openpty()
    proc = None
    try:
        attrs = termios.tcgetattr(slave)
        attrs[3] &= ~termios.ECHO
        termios.tcsetattr(slave, termios.TCSANOW, attrs)
        proc = subprocess.Popen(
            config.login_command(),
            stdin=slave,
            stderr=slave,
            stdout=subprocess.PIPE,
            env={**os.environ, "LC_ALL": "C"},
        )
        os.close(slave)
        slave = None
        output = window = b""
        phase = 0
        deadline = time.monotonic() + 60
        streams = [master, proc.stdout]
        while streams:
            if time.monotonic() > deadline:
                raise RuntimeError("Authentication timed out.")
            for fd in select.select([*streams, control], [], [], 0.2)[0]:
                if fd == control:
                    handle_control(control, config)
                    continue
                try:
                    chunk = os.read(fd if fd == master else fd.fileno(), 8192)
                except OSError:
                    if fd != master:
                        raise
                    chunk = b""
                if not chunk:
                    streams.remove(fd)
                elif fd != master:
                    output += chunk
                    if len(output) > 65536:
                        raise RuntimeError("Unexpected authentication output.")
                else:
                    window = (window + chunk)[-16384:]
                    if next_prompt(window, phase):
                        field = "password" if phase == 0 else "response"
                        if field not in credentials:
                            raise RuntimeError("Enable one-time codes in extension preferences.")
                        os.write(master, credentials.pop(field).encode() + b"\n")
                        phase += 1
                        window = b""
        if proc.wait(timeout=3) != 0 or not phase:
            raise RuntimeError("Login failed. Check credentials and gateway settings.")
        fields = dict(x.split("=", 1) for x in shlex.split(output.decode()) if "=" in x)
        return {
            k: fields[k] for k in ("COOKIE", "CONNECT_URL", "RESOLVE", "FINGERPRINT") if k in fields
        }
    finally:
        credentials.clear()
        stop_process(proc)
        if proc:
            proc.stdout.close()
        os.close(master)
        if slave is not None:
            os.close(slave)


def proxy_ready(port):
    try:
        with socket.create_connection(("127.0.0.1", port), 0.15) as sock:
            sock.sendall(b"\x05\x01\x00")
            return sock.recv(2, socket.MSG_WAITALL) == b"\x05\x00"
    except OSError:
        return False


def stop_orphan(port):
    # Only under the session lock. Never stop another proxy just because it
    # listens on our port. Require the exact command, owner and support path.
    def inspect(*args):
        return subprocess.check_output(
            args, stderr=subprocess.DEVNULL, text=True, timeout=0.5
        ).splitlines()

    try:
        listeners = inspect(
            "/usr/sbin/lsof",
            "-nP",
            "-a",
            f"-iTCP@127.0.0.1:{port}",
            "-sTCP:LISTEN",
            "-FpRcu",
        )
        if len(listeners) != 5 or listeners[1:4] != ["R1", "cocproxy", f"u{os.getuid()}"]:
            return
        pid = int(listeners[0].removeprefix("p"))
        if pid <= 1:
            return
        cwd = inspect("/usr/sbin/lsof", "-nP", "-a", "-p", str(pid), "-d", "cwd", "-Fn")
        if "n" + os.getcwd() not in cwd:
            return
        command = inspect("/bin/ps", "-ww", "-p", str(pid), "-o", "ppid=,uid=,command=")
        if len(command) != 1:
            return
        parts = command[0].split()
        if any(
            parts == ["1", str(os.getuid()), prefix + "/ocproxy", "-D", str(port)]
            for prefix in PREFIXES
        ):
            os.kill(pid, signal.SIGTERM)
    except (OSError, ValueError, subprocess.SubprocessError):
        # If ownership cannot be established, leave the listener alone.
        return


def wait_for_port(port):
    # ocproxy can outlive its parent briefly after a successful disconnect.
    for attempt in range(21):
        with socket.socket() as probe:
            try:
                # Match ocproxy: reuse closed connections in TIME_WAIT, never a live listener.
                probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                probe.bind(("127.0.0.1", port))
                return
            except OSError as error:
                if attempt == 3 and error.errno == errno.EADDRINUSE:
                    stop_orphan(port)
                if attempt == 20:
                    raise RuntimeError(
                        f"Cannot bind port {port}. Check your SOCKS5 port preference."
                    ) from None
        time.sleep(0.1)


def checked_status(reply):
    parts = reply.split()
    if len(parts) < 2 or parts[0] not in ("connected", "connecting"):
        raise RuntimeError("Invalid proxy status.")
    if parts[0] == "connected" and not proxy_ready(int(parts[1])):
        parts[0] = "degraded"
    return " ".join(parts)


def check_control_directory():
    st = BASE.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o077:
        raise RuntimeError("Unsafe permissions on the local control directory.")


@contextmanager
def control_socket():
    """Keep one lock and one control socket for the lifetime of a user session."""
    os.umask(0o077)
    BASE.mkdir(mode=0o700, exist_ok=True)
    check_control_directory()
    with (BASE / "lock").open("a") as lock, socket.socket(socket.AF_UNIX) as control:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError("Proxy already running. Disconnect first.") from None
        if CONTROL.is_socket():
            CONTROL.unlink()
        control.bind(str(CONTROL))
        try:
            control.listen(4)
            yield control
        finally:
            CONTROL.unlink(missing_ok=True)


def notify_views():
    # The UI watches this socket. Periodic health checks also work without the hint.
    with suppress(OSError):
        os.utime(CONTROL, None)


def handle_control(control, config, health=None, stop=None):
    """Respond during both login and tunneling. Return True only for a requested stop."""
    with control.accept()[0] as peer:
        peer.settimeout(0.2)
        try:
            command = peer.recv(16).strip()
        except OSError:
            return False
        if command == b"status":
            state = "connected" if health else "connecting"
            started = health.started if health else 0
            with suppress(OSError):
                peer.sendall(f"{state} {config.port} {started} {config.gateway}\n".encode())
        elif stop is not None and command in (b"stop", b"logout"):
            ok = stop(command == b"logout")
            with suppress(OSError):
                peer.sendall(b"stopped\n" if ok else b"failed\n")
            return True
    return False


class ProxyHealth:
    """Allow transient SOCKS delays, but detect a hung proxy even if the VPN still runs."""

    def __init__(self):
        self.started = int(time.time())
        self.failures = 0
        self.next_probe = time.monotonic() + 5

    def failed(self, port):
        now = time.monotonic()
        if now < self.next_probe:
            return False
        self.failures = 0 if proxy_ready(port) else self.failures + 1
        self.next_probe = now + (1 if self.failures else 5)
        return self.failures >= 3


def supervise(control, config, session, command, credentials, respond=report):
    """Only local proxy failures can request a restart. Never replay login input."""
    retries = []
    while True:
        try:
            restart = run_tunnel(control, config, session, command, credentials, respond)
        except (OSError, RuntimeError, ValueError, KeyError, subprocess.TimeoutExpired):
            if command == "recover":
                return
            raise
        if not restart:
            return
        now = time.monotonic()
        retries = [t for t in retries if now - t < 300]
        if len(retries) >= 2:
            return
        retries.append(now)
        command, credentials = "recover", {}
        notify_views()


def run_tunnel(control, config, session, command, credentials, respond=report):
    """Return True to retry only when the local proxy stops responding."""
    wait_for_port(config.port)
    if command == "connect":
        session.update(authenticate(config, credentials, control))

    proc = subprocess.Popen(
        config.tunnel_command(session),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env={**os.environ, "LC_ALL": "C"},
    )
    released = False

    def stop(logout):
        nonlocal released
        if logout:
            session.clear()
        ok = stop_process(proc, signal.SIGINT if logout else signal.SIGHUP)
        try:
            wait_for_port(config.port)
        except RuntimeError:
            return False
        released = True
        return ok

    try:
        with proc.stdin:
            proc.stdin.write(session["COOKIE"].encode() + b"\n")
        deadline = time.monotonic() + 35
        health = None
        window = b""
        while True:
            ready = select.select([control, proc.stdout], [], [], 0.2)[0]
            if control in ready and handle_control(control, config, health, stop):
                return False
            if proc.stdout in ready:
                chunk = os.read(proc.stdout.fileno(), 8192)
                if not chunk:
                    break
                if not health:
                    window = (window + chunk)[-16384:]
            elif proc.poll() is not None:
                # A surviving child can hold the pipe open after OpenConnect exits.
                break

            if health:
                if health.failed(config.port):
                    stop_process(proc, signal.SIGHUP)
                    return True
                continue
            if time.monotonic() > deadline:
                raise RuntimeError("Timed out waiting for the VPN and SOCKS5 proxy.")
            if b"CSTP connected" not in window or not proxy_ready(config.port):
                continue

            window = b""
            health = ProxyHealth()
            notify_views()
            if command != "recover":
                respond("OK")

        if health:
            return False  # Do not override a gateway shutdown.
        refused = rb"HTTP/\S+ (401|403)\b|cookie was rejected|session expired|unauthorized"
        if command != "connect" and re.search(refused, window, re.IGNORECASE):
            session.clear()
            if command != "recover":
                respond("AUTH_REQUIRED")
            return False
        raise RuntimeError("Could not establish the tunnel. Check the gateway or sign in again.")
    finally:
        stop_process(proc)
        proc.stdout.close()
        if not released:
            stop_orphan(config.port)


def read_credentials(data):
    password = data["password"]
    if (
        not password
        or len(password.encode()) > 512
        or any(ord(c) < 32 or ord(c) == 127 for c in password)
    ):
        raise RuntimeError("Enter a password without control characters (up to 512 bytes).")
    credentials = {"password": password}
    if data["useResponse"]:
        if not re.fullmatch(r"[0-9]{6}", data.get("response") or ""):
            raise RuntimeError("Enter a six-digit one-time code.")
        credentials["response"] = data["response"]
    return credentials


def profile(settings):
    # Bind session reuse to the login identity without sending credentials over IPC.
    identity = [(settings.get(k) or "").strip() for k in ("gateway", "username", "authGroup")]
    return hashlib.sha256(json.dumps(identity).encode()).hexdigest()


def idle(control, config, session, identity):
    """Keep one disconnected session in this process only. Never export its cookie."""
    deadline = time.time() + IDLE_TIMEOUT
    notify_views()
    while session:
        remaining = deadline - time.time()
        if remaining <= 0 or not select.select([control], [], [], remaining)[0] or time.time() >= deadline:
            session.clear()
            return
        with control.accept()[0] as peer:
            peer.settimeout(0.5)

            def reply(message):
                with suppress(OSError):
                    peer.sendall((message + "\n").encode())
                peer.close()

            try:
                with peer.makefile("rb") as stream:
                    args = stream.readline(128).strip().split()
            except OSError:
                continue
            if args == [b"status"]:
                reply("saved " + identity)
                continue
            elif args == [b"logout"]:
                session.clear()
                reply("stopped")
                return
            elif args == [b"connect"]:
                # Borrow the launcher's input pipe, never the saved cookie. Keep the
                # original session and its expiry until both CSTP and SOCKS5 are ready.
                try:
                    peer.sendall(b"ready\n")
                    candidate, key, credentials = receive_login(peer)
                except RuntimeError as err:
                    reply(str(err))
                    continue
                except (OSError, ValueError, KeyError, TypeError, AttributeError):
                    reply("Invalid sign-in request.")
                    continue
                pending = {}

                def connected(message):
                    nonlocal config, identity, session
                    if message == "OK":
                        session.clear()
                        config, identity, session = candidate, key, pending
                    reply(message)

                command, target, active, respond = "connect", candidate, pending, connected
            elif len(args) == 3 and args[0] == b"resume":
                if (
                    args[1] != identity.encode()
                    or not args[2].isdigit()
                    or not 1024 <= int(args[2]) <= 65535
                ):
                    reply("AUTH_REQUIRED")
                    continue
                config.port = int(args[2])
                command, target, active, credentials, respond = "resume", config, session, {}, reply
            else:
                continue

            notify_views()
            try:
                supervise(control, target, active, command, credentials, respond)
            except RuntimeError as err:
                reply(str(err))
            except (OSError, ValueError, KeyError, subprocess.TimeoutExpired):
                reply("Could not establish the VPN session.")
            else:
                if active is session:
                    deadline = time.time() + IDLE_TIMEOUT
            finally:
                if active is not session:
                    active.clear()
                credentials.clear()
                notify_views()


def receive_login(peer):
    # Node supplies either a pipe or a socket. Limit both input size and wait
    # time so a stalled launcher cannot block the existing session.
    _, fds, _, _ = socket.recv_fds(peer, 1, 1)
    if not fds:
        raise ValueError()
    with os.fdopen(fds[0], "rb", buffering=0) as stream:
        mode = os.fstat(stream.fileno()).st_mode
        if not (stat.S_ISFIFO(mode) or stat.S_ISSOCK(mode)):
            raise ValueError()
        deadline = time.monotonic() + 1
        data = bytearray()
        while len(data) < 16384:
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not select.select([stream], [], [], remaining)[0]:
                raise ValueError()
            chunk = stream.read(16384 - len(data))
            if not chunk:
                break
            data.extend(chunk)
            if b"\n" in chunk:
                break
        return read_login(data)


def read_login(raw):
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError()
    return Config(data), profile(data), read_credentials(data)


def request(command, settings):
    """Return None only when no helper owns the control socket."""
    with socket.socket(socket.AF_UNIX) as ctl:
        ctl.settimeout(45 if command == "resume" else 5 if command == "status" else 8)
        try:
            if command == "connect":
                check_control_directory()
                st = CONTROL.lstat()
                if not stat.S_ISSOCK(st.st_mode) or st.st_uid != os.getuid():
                    raise RuntimeError("Unsafe local control socket.")
            ctl.connect(str(CONTROL))
        except (FileNotFoundError, ConnectionRefusedError):
            return None
        message = command
        if command == "resume":
            message = f"resume {profile(settings)} {Config(settings).port}"
        ctl.sendall(message.encode() + b"\n")
        with ctl.makefile("rb") as stream:
            reply = stream.readline(8192).decode().strip()
        if command == "connect":
            if reply != "ready":
                raise RuntimeError("Proxy already running. Disconnect first.")
            ctl.settimeout(110)
            socket.send_fds(ctl, [b"i"], [sys.stdin.fileno()])
            sys.stdin.close()
            with ctl.makefile("rb") as stream:
                return stream.readline(8192).decode().strip() or "Sign-in interrupted."
        if command == "status":
            if reply.startswith("saved "):
                return "saved" if reply == "saved " + profile(settings) else "empty"
            return checked_status(reply)
        if command == "resume":
            return reply or "Proxy already running."
        if reply != "stopped":
            raise RuntimeError("Disconnect was not confirmed.")
        return "SIGNED_OUT" if command == "logout" else "STOPPED"


def main():
    command = sys.argv[1] if len(sys.argv) > 1 else "connect"
    if command not in ("status", "stop", "logout", "connect", "resume"):
        raise RuntimeError("Unknown proxy command.")
    if command != "connect":
        data = json.loads(sys.stdin.readline(16384) or "{}")
        sys.stdin.close()
        reply = request(command, data)
        if reply is not None:
            return report(reply)
        if command == "stop":
            raise RuntimeError("No proxy session found.")
        if command == "status":
            return report("empty" if data else "offline")
        return report("SIGNED_OUT" if command == "logout" else "AUTH_REQUIRED")

    reply = request("connect", {})
    if reply is not None:
        return report(reply)
    with sys.stdin:
        config, identity, credentials = read_login(sys.stdin.readline(16384))
    with control_socket() as control:
        session = {}
        supervise(control, config, session, "connect", credentials)
        if session:
            idle(control, config, session, identity)


if __name__ == "__main__":

    def terminate(signum, frame):
        raise SystemExit(1)

    signal.signal(signal.SIGTERM, terminate)
    try:
        main()
    except RuntimeError as err:
        report(str(err))
        sys.exit(1)
    except (OSError, KeyError, ValueError, TypeError, subprocess.TimeoutExpired):
        report("Proxy operation failed. Check dependencies and connection status.")
        sys.exit(1)
`;
