import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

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

const source = String.raw`import fcntl
import json
import os
import pty
import re
import select
import signal
import socket
import stat
import subprocess
import sys
import termios
import time
from pathlib import Path
from urllib.parse import urlsplit

# The launcher sets cwd to Raycast's supportPath. Relative socket names
# avoid the macOS sockaddr_un length limit on long support paths.
BASE = Path("session")
CONTROL = BASE / "control"
PREFIXES = ("/opt/homebrew/bin", "/usr/local/bin")


def find(name):
    for prefix in PREFIXES:
        candidate = prefix + "/" + name
        if os.access(candidate, os.X_OK):
            return candidate
    raise RuntimeError("Missing dependency. Run brew install " + name)


def report(msg):
    print(msg, flush=True)


def next_prompt(window, phase):
    if not re.search(rb"(?:^|\n)(?:Password|Response):[ \t]*\Z", window):
        return False
    expected = b"Password:" if phase == 0 else b"Response:"
    if phase > 1 or window.split(b"\n")[-1].strip() != expected:
        raise RuntimeError(
            "Unexpected authentication prompt. Check your login settings."
        )
    return True


def stop_process(proc):
    if proc is not None and proc.poll() is None:
        proc.send_signal(signal.SIGINT)
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


def serve(credentials, argv, port):
    steps = len(credentials)
    os.umask(0o077)
    BASE.mkdir(mode=0o700, exist_ok=True)
    st = BASE.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o077:
        raise RuntimeError("Unsafe permissions on the local control directory.")
    # Only the lock owner may remove a socket left by an interrupted session.
    with (BASE / "lock").open("a") as lock, socket.socket(socket.AF_UNIX) as control:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError("Proxy already running. Disconnect first.") from None
        if CONTROL.is_socket():
            CONTROL.unlink()
        try:
            control.bind(str(CONTROL))
        except OSError:
            raise RuntimeError("Could not create the local control socket.") from None
        master = slave = None
        proc = None
        try:
            control.listen(4)
            with socket.socket() as probe:
                try:
                    probe.bind(("127.0.0.1", port))
                except OSError:
                    raise RuntimeError(
                        f"Cannot bind port {port}. Check your SOCKS5 port preference."
                    ) from None
            master, slave = pty.openpty()
            attrs = termios.tcgetattr(slave)
            attrs[3] &= ~termios.ECHO
            termios.tcsetattr(slave, termios.TCSANOW, attrs)
            proc = subprocess.Popen(
                argv,
                stdin=slave,
                stdout=slave,
                stderr=slave,
                env={**os.environ, "LC_ALL": "C"},
            )
            os.close(slave)
            slave = None
            window = b""
            phase = 0
            cstp = False
            ready = False
            deadline = time.monotonic() + 45
            while proc.poll() is None:
                readers, _, _ = select.select([control, master], [], [], 0.2)
                if control in readers:
                    with control.accept()[0] as peer:
                        peer.settimeout(0.2)
                        try:
                            command = peer.recv(16).strip()
                            if command == b"status":
                                peer.sendall(
                                    f"connected {port}\n".encode()
                                    if ready
                                    else f"connecting {port}\n".encode()
                                )
                            elif command == b"stop":
                                stop_process(proc)
                                peer.sendall(b"stopped\n")
                                return
                        except OSError:
                            pass
                if master in readers:
                    try:
                        data = os.read(master, 8192)
                    except OSError:
                        break
                    if not data:
                        break
                    if not ready:
                        window = (window + data)[-16384:]
                        if next_prompt(window, phase):
                            if phase >= steps:
                                raise RuntimeError(
                                    "Enable one-time codes in extension preferences."
                                )
                            value = credentials.pop(
                                "password" if phase == 0 else "response"
                            )
                            os.write(master, value.encode("utf-8") + b"\n")
                            del value
                            phase += 1
                            window = b""
                        if phase == steps and b"CSTP connected" in window:
                            cstp = True
                if not ready and cstp:
                    try:
                        with socket.create_connection(
                            ("127.0.0.1", port), 0.12
                        ) as sock:
                            sock.sendall(b"\x05\x01\x00")
                            if sock.recv(2, socket.MSG_WAITALL) == b"\x05\x00":
                                ready = True
                                report("OK")
                    except OSError:
                        pass
                if not ready and time.monotonic() > deadline:
                    raise RuntimeError(
                        "Timed out waiting for VPN login and SOCKS5 readiness."
                    )
            if not ready:
                raise RuntimeError(
                    "Connection failed. Check credentials, gateway, and authentication settings."
                )
        finally:
            stop_process(proc)
            for fd in (master, slave):
                if fd is not None:
                    os.close(fd)
            CONTROL.unlink(missing_ok=True)


def build_command(settings):
    gateway = settings["gateway"].strip()
    username = settings["username"].strip()
    group = (settings.get("authGroup") or "").strip()
    raw_port = settings["port"].strip()
    if (
        not re.fullmatch(r"[1-9][0-9]{3,4}", raw_port)
        or not 1024 <= int(raw_port) <= 65535
    ):
        raise RuntimeError("Set the SOCKS5 port to a number from 1024 to 65535.")
    if not username or not username.isprintable() or not group.isprintable():
        raise RuntimeError(
            "Check the username and authentication group in preferences."
        )
    try:
        url = urlsplit(gateway)
        if (
            url.scheme != "https"
            or not url.hostname
            or url.username is not None
            or url.port == 0
            or re.search(r"[\s\\?#]", gateway)
            or not gateway.isprintable()
            or not gateway.lower().startswith("https://")
        ):
            raise ValueError
    except ValueError:
        raise RuntimeError(
            "Set an HTTPS gateway URL without credentials, query, or fragment."
        ) from None
    argv = [find("openconnect"), "--protocol=anyconnect", f"--user={username}"]
    if group:
        argv.append(f"--authgroup={group}")
    argv.extend(
        ["--script-tun", "--script", f"{find('ocproxy')} -D {raw_port}", gateway]
    )
    return argv, int(raw_port)


def main():
    if sys.argv[1:] in (["stop"], ["status"]):
        command = sys.argv[1]
        with socket.socket(socket.AF_UNIX) as ctl:
            ctl.settimeout(5)
            try:
                ctl.connect(str(CONTROL))
            except (FileNotFoundError, ConnectionRefusedError):
                if command == "status":
                    report("offline")
                    return
                raise RuntimeError("No proxy session found.") from None
            ctl.sendall(command.encode() + b"\n")
            reply = ctl.recv(32)
            if command == "status":
                report(reply.decode().strip())
            elif reply != b"stopped\n":
                raise RuntimeError("Disconnect was not confirmed.")
        return
    data = json.loads(sys.stdin.readline(8192))
    password = data["password"]
    sys.stdin.close()
    if (
        not password
        or len(password.encode()) > 512
        or any(ord(c) < 32 or ord(c) == 127 for c in password)
    ):
        raise RuntimeError(
            "Enter a password without control characters (up to 512 bytes)."
        )
    credentials = {"password": password}
    if data["useResponse"]:
        if not re.fullmatch(r"[0-9]{6}", data.get("response") or ""):
            raise RuntimeError("Enter a six-digit one-time code.")
        credentials["response"] = data["response"]
    argv, port = build_command(data)
    del password, data
    serve(credentials, argv, port)


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as err:
        report(str(err))
        sys.exit(1)
    except (OSError, KeyError, ValueError):
        report("Proxy operation failed. Check dependencies and connection status.")
        sys.exit(1)
`;
