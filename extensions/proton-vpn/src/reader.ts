// Passive reader for the Homebrew client. Runs in its isolated Python with `python3 -I -B -c`.
export const reader = String.raw`"""Read the active Homebrew client without invoking its command dispatcher."""
import json
import os
import re
import stat
import subprocess
import sys
import time
from pathlib import Path


blocked = False
WIREGUARD_RUN = globals().get("WIREGUARD_RUN", Path("/var/run/wireguard"))
REQUIRED_TOOLS = ("wg", "wg-quick", "wireguard-go", "bash")
HOMEBREW_PREFIXES = ("/opt/homebrew/", "/usr/local/")
UTUN_DEV_RE = re.compile(r"utun[0-9]+")
UTUN_SOCK_RE = re.compile(r"utun[0-9]+\.sock")
CODE_RE = re.compile(r"[A-Z]{2}")
SC_NAME_RE = re.compile(r"([A-Z]{2})-([A-Z]{2})#[0-9]+")
REG_NAME_RE = re.compile(r"([A-Z]{2})(?:-[A-Z]{2}|-FREE)?#[0-9]+")
FAST_SCAN_MIN_BYTES = 65536
FAST_SCAN_CHUNK_BYTES = 256 * 1024
JSON_WHITESPACE = frozenset(b" \t\r\n")


def passive_only(event, args):
    global blocked
    # Guard against new side effects in the fork's internal reader. This is
    # a regression check, not a sandbox for untrusted code.
    if event == "subprocess.Popen":
        program, argv = args[:2]
        if (program == "/sbin/ifconfig" and len(argv) == 2 and argv[0] == program
                and UTUN_DEV_RE.fullmatch(argv[1])):
            return
        blocked = True
        raise PermissionError("Unexpected status subprocess")
    if event == "open" and args[2] & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC):
        # tempfile.gettempdir() probes writable directories with O_EXCL tmp* files.
        # Deny those probes without losing the connection state, but mark other
        # exclusive creates as blocked.
        target = args[0] if isinstance(args[0], str) else ""
        if not (args[2] & os.O_EXCL and os.path.basename(target).startswith("tmp")):
            blocked = True
        raise PermissionError("Unexpected status write")
    if event in ("os.system", "os.exec", "os.posix_spawn", "os.mkdir", "os.rmdir", "os.remove",
                 "os.rename", "os.utime", "os.chmod", "os.chown", "os.link", "os.symlink",
                 "os.truncate", "os.ftruncate", "os.kill", "os.killpg", "shutil.rmtree",
                 "socket.__new__", "socket.connect", "socket.sendto", "socket.bind",
                 "socket.socketpair"):
        blocked = True
        raise PermissionError("Unexpected status action")


if __name__ == "__main__":
    sys.addaudithook(passive_only)

try:
    from proton.vpn.macos import vpn
except ImportError:
    raise SystemExit(78)

if not callable(getattr(vpn, "status", None)) or not all(
    hasattr(vpn, name) for name in ("CONNECTION", "WG_CONFIG", "SETTINGS", "SERVER_LIST")
):
    raise SystemExit(78)


def is_unpatched_vpn_func(fn, name):
    return (
        type(fn) is type(is_unpatched_vpn_func)
        and fn.__module__ == vpn.__name__
        and fn.__qualname__ == name
    )


def make_country_name():
    cache = {}
    orig_country_name = getattr(vpn, "country_name", None)
    loader = getattr(vpn, "_country_codes", None)
    use_codes = is_unpatched_vpn_func(orig_country_name, "country_name") and callable(loader)
    codes_mod = None

    def lookup(code):
        nonlocal codes_mod, use_codes
        name = cache.get(code)
        if name is not None:
            return name
        if use_codes:
            try:
                if codes_mod is None:
                    codes_mod = loader()
                name = codes_mod.get_country_name_by_code(code) or code
            except (AttributeError, TypeError):
                use_codes = False
                name = orig_country_name(code)
        else:
            name = orig_country_name(code)
        cache[code] = name
        return name

    return lookup


def read_max_tier(path):
    with path.open("rb") as fh:
        size = os.fstat(fh.fileno()).st_size
        if size <= 8192:
            data = json.loads(fh.read())
            return data.get("MaxTier") if isinstance(data, dict) else None
        head = fh.read(256).lstrip(b" \t\r\n")
        if not head.startswith(b"{"):
            return None
        for window in (4096, 16384):
            offset = max(0, size - window)
            fh.seek(offset)
            tail = fh.read()
            if offset == 0:
                data = json.loads(tail)
                return data.get("MaxTier") if isinstance(data, dict) else None
            rstripped = tail.rstrip(b" \t\r\n")
            if rstripped and not rstripped.endswith(b"}"):
                return None
            pos = len(tail)
            for _ in range(32):
                bracket = tail.rfind(b"]", 0, pos)
                if bracket == -1:
                    break
                pos = bracket
                after = tail[bracket + 1:].lstrip(b" \t\r\n")
                if not after.startswith(b","):
                    continue
                try:
                    parsed = json.loads(b"{" + after[1:])
                except ValueError:
                    continue
                if isinstance(parsed, dict) and "MaxTier" in parsed:
                    return parsed["MaxTier"]
    data = json.loads(path.read_bytes())
    return data.get("MaxTier") if isinstance(data, dict) else None


def _preceding_backslashes(buf, index):
    count = 0
    i = index - 1
    while i >= 0 and buf[i] == 92:  # '\\'
        count += 1
        i -= 1
    return count


def _valid_tail_framing(tail):
    pos = len(tail)
    for _ in range(16):
        bracket = tail.rfind(b"]", 0, pos)
        if bracket == -1:
            return False
        pos = bracket
        after = tail[bracket + 1:].lstrip(b" \t\r\n")
        if after == b"}":
            return True
        if after.startswith(b","):
            try:
                if isinstance(json.loads(b"{" + after[1:]), dict):
                    return True
            except ValueError:
                continue
    return False


def _extract_logical_server(fh, size, hit_pos, server_name, decoder):
    for back, fwd in ((4096, 32768), (65536, 131072)):
        win_start = max(0, hit_pos - back)
        win_end = min(size, hit_pos + fwd)
        fh.seek(win_start)
        buf = fh.read(win_end - win_start)
        rel_hit = hit_pos - win_start
        if buf[rel_hit:rel_hit + 6] != b'"Name"':
            return None
        in_string = False
        depth = 0
        obj_start = None
        i = rel_hit - 1
        ambiguous_bs = False
        while i >= 0:
            ch = buf[i]
            if ch == 34:  # '"'
                bs = _preceding_backslashes(buf, i)
                if i - bs == 0 and win_start > 0 and buf[0] == 92:
                    ambiguous_bs = True
                    break
                if bs % 2 == 0:
                    in_string = not in_string
            elif not in_string:
                if ch == 125:  # '}'
                    depth += 1
                elif ch == 123:  # '{'
                    if depth == 0:
                        obj_start = i
                        break
                    depth -= 1
            i -= 1
        if ambiguous_bs or obj_start is None:
            continue
        abs_obj_start = win_start + obj_start
        if abs_obj_start == 0:
            return None
        prev_idx = obj_start - 1
        while prev_idx >= 0 and buf[prev_idx] in JSON_WHITESPACE:
            prev_idx -= 1
        if prev_idx >= 0:
            prev_byte = buf[prev_idx]
        else:
            pre_start = max(0, win_start - 128)
            fh.seek(pre_start)
            pre = fh.read(win_start - pre_start).rstrip(b" \t\r\n")
            if not pre:
                return None
            prev_byte = pre[-1]
        if prev_byte not in (91, 44):  # '[' or ','
            return None
        tail = buf[obj_start:]
        last_close = tail.rfind(b"}")
        if last_close == -1:
            continue
        try:
            text = tail[:last_close + 1].decode("utf-8")
            obj, end_idx = decoder.raw_decode(text)
        except (UnicodeDecodeError, ValueError):
            continue
        if (isinstance(obj, dict) and obj.get("Name") == server_name
                and "LogicalServers" not in obj
                and "EntryIP" not in obj
                and len(text[:end_idx].encode("utf-8")) > (rel_hit - obj_start)):
            return obj
        return None
    return None


def find_logical_server_fast(path, server_name):
    if not isinstance(server_name, str) or not server_name or not server_name.isascii():
        return None
    try:
        with path.open("rb") as fh:
            size = os.fstat(fh.fileno()).st_size
            if size <= FAST_SCAN_MIN_BYTES:
                return None
            enc = json.dumps(server_name).encode("ascii")
            enc_len = len(enc)
            overlap = enc_len + 64
            hits = []
            tail = b""
            end_tail = b""
            offset = 0
            first_checked = False
            has_logical_servers = False
            last_non_ws = None
            while True:
                chunk = fh.read(FAST_SCAN_CHUNK_BYTES)
                if not chunk:
                    break
                if not first_checked:
                    stripped = chunk.lstrip(b" \t\r\n")
                    if stripped:
                        first_checked = True
                        if stripped[0] != 123:  # '{'
                            return []
                rstripped = chunk.rstrip(b" \t\r\n")
                if rstripped:
                    last_non_ws = rstripped[-1]
                buf = tail + chunk
                base = offset - len(tail)
                if not has_logical_servers and b'"LogicalServers"' in buf:
                    has_logical_servers = True
                search_from = max(0, len(tail) - enc_len + 1) if tail else 0
                pos = buf.find(enc, search_from)
                while pos != -1:
                    name_start = None
                    if pos >= 8 and buf[pos - 8:pos] == b'"Name": ':
                        name_start = pos - 8
                    elif pos >= 7 and buf[pos - 7:pos] == b'"Name":':
                        name_start = pos - 7
                    else:
                        i = pos - 1
                        while i >= 0 and buf[i] in JSON_WHITESPACE:
                            i -= 1
                        if i < 0 and base > 0:
                            return None
                        if i >= 0 and buf[i] == 58:  # ':'
                            i -= 1
                            while i >= 0 and buf[i] in JSON_WHITESPACE:
                                i -= 1
                            if i < 5 and base > 0:
                                return None
                            if i >= 5 and buf[i - 5:i + 1] == b'"Name"':
                                name_start = i - 5
                    if name_start is not None:
                        bs = _preceding_backslashes(buf, name_start)
                        if (name_start == 0 or (name_start - bs == 0 and buf[0] == 92)) and base > 0:
                            return None
                        if bs % 2 == 0:
                            abs_pos = base + name_start
                            if not hits or abs_pos > hits[-1]:
                                hits.append(abs_pos)
                                if len(hits) > 4:
                                    return None
                    pos = buf.find(enc, pos + 1)
                offset += len(chunk)
                tail = buf[-overlap:] if len(buf) >= overlap else buf
                end_tail = chunk[-4096:] if len(chunk) >= 4096 else (end_tail + chunk)[-4096:]
            if not first_checked or last_non_ws != 125:  # '}'
                return []
            if not has_logical_servers or not _valid_tail_framing(end_tail):
                return None
            if not hits:
                return []
            decoder = json.JSONDecoder()
            results = []
            for hit_pos in hits:
                obj = _extract_logical_server(fh, size, hit_pos, server_name, decoder)
                if obj is None:
                    return None
                results.append(obj)
            return results
    except OSError:
        return None


def root_only_dir_chain(folder):
    for current in (folder, *folder.parents):
        info = current.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            return False
    return True


def helper_state():
    # setup --check calls sudo. Only inspect files here. This cannot prove
    # that the user is authorized to run the helper or is signed in.
    try:
        from proton.vpn.macos import privileged
    except ImportError:
        return "unknown"
    try:
        helper = privileged.HELPER
        info = helper.lstat()
    except FileNotFoundError:
        return "missing"
    except (OSError, AttributeError):
        return "unknown"
    try:
        if not root_only_dir_chain(helper.parent):
            return "unknown"
        if not stat.S_ISREG(info.st_mode) or info.st_uid or info.st_mode & 0o022:
            return "unknown"
        if not info.st_mode & 0o111 or helper.read_bytes() != privileged.SOURCE.read_bytes():
            return "different"
        if not root_only_dir_chain(privileged.TOOLS):
            return "unknown"
        for name in REQUIRED_TOOLS:
            tool = (privileged.TOOLS / name).lstat()
            if not stat.S_ISREG(tool.st_mode) or tool.st_uid or tool.st_mode & 0o022 or not tool.st_mode & 0o111:
                return "unknown"
        lib_dir = privileged.TOOLS / "lib"
        try:
            lib_info = lib_dir.lstat()
        except FileNotFoundError:
            lib_info = None
        if lib_info is not None:
            if not stat.S_ISDIR(lib_info.st_mode) or lib_info.st_uid or lib_info.st_mode & 0o022:
                return "unknown"
            with os.scandir(lib_dir) as entries:
                for entry in entries:
                    item_info = Path(entry.path).lstat()
                    if not stat.S_ISREG(item_info.st_mode) or item_info.st_uid or item_info.st_mode & 0o022:
                        return "unknown"
        sources_path = privileged.TOOLS / "sources.json"
        sources_info = sources_path.lstat()
        if not stat.S_ISREG(sources_info.st_mode) or sources_info.st_uid or sources_info.st_mode & 0o022:
            return "unknown"
        sources = json.loads(sources_path.read_text())
        if not isinstance(sources, dict) or not set(REQUIRED_TOOLS) <= sources.keys():
            return "unknown"
        import shutil
        brew_path = getattr(privileged, "HOMEBREW", "/opt/homebrew/bin:/usr/local/bin")
        for name in REQUIRED_TOOLS:
            recorded = sources.get(name)
            if not isinstance(recorded, str) or not recorded.startswith(HOMEBREW_PREFIXES) or "\n" in recorded:
                return "unknown"
            if not shutil.which(name, path=brew_path):
                return "unknown"
        return "outdated" if privileged.outdated_tools() else "present"
    except (OSError, ValueError, TypeError, AttributeError):
        return "unknown"


def verify_no_tunnel():
    if vpn.tunnel_device():
        raise RuntimeError("Tunnel still present")
    # Upstream tunnel_device() uses Path.glob(), which suppresses filesystem errors
    # on Python 3.13, and ignores nonzero ifconfig results. Verify positively.
    try:
        with os.scandir(WIREGUARD_RUN) as handle:
            entries = list(handle)
    except FileNotFoundError:
        return
    except OSError as error:
        raise RuntimeError("Cannot inspect WireGuard sockets") from error
    ipv4 = getattr(vpn, "IPV4_ADDRESS", "10.2.0.2")
    try:
        from proton.vpn.macos import tunnel as macos_tunnel
        ipv4 = getattr(macos_tunnel, "IPV4_ADDRESS", ipv4)
    except ImportError:
        pass
    for entry in entries:
        if not UTUN_SOCK_RE.fullmatch(entry.name):
            continue
        device = entry.name[:-5]
        probe = subprocess.run(
            ["/sbin/ifconfig", device], capture_output=True, text=True, check=False, timeout=2
        )
        if probe.returncode != 0 or not probe.stdout:
            raise RuntimeError("Cannot inspect tunnel interface")
        if f"inet {ipv4} " in probe.stdout:
            raise RuntimeError("Tunnel still present")


def secure_route(item):
    entry, code, name = item.get("EntryCountry"), item.get("ExitCountry"), item.get("Name")
    if not (isinstance(entry, str) and isinstance(code, str) and isinstance(name, str) and entry != code):
        return False
    match = SC_NAME_RE.fullmatch(name)
    return (match is not None and match.group(1) == entry and match.group(2) == code
            and not item["Features"] & vpn.TOR_FEATURE)


def _hint_server_name():
    try:
        persisted = json.loads(vpn.CONNECTION.read_text())
    except (OSError, ValueError):
        persisted = {}
    if not isinstance(persisted, dict):
        persisted = {}
    try:
        with vpn.WG_CONFIG.open() as config:
            line1 = config.readline(256).rstrip("\r\n")
            line2 = config.readline(256).rstrip("\r\n")
        if (line1 and line2
                and line1.removeprefix("# Connection ") != persisted.get("connection_id")
                and time.time() - vpn.WG_CONFIG.stat().st_mtime < 60):
            return line2.removeprefix("# Server ")
    except OSError:
        pass
    server = persisted.get("server")
    if isinstance(server, dict):
        name = server.get("server_name")
        if isinstance(name, str) and name:
            return name
    return None


def status(country_lookup=None):
    # Both CLI status commands call renew_stalled_watching after printing JSON.
    # Only use the underlying reader. Never fall back to the command dispatcher.
    orig_logicals = getattr(vpn, "logicals", None)
    orig_country_name = getattr(vpn, "country_name", None)
    if country_lookup is None:
        country_lookup = make_country_name()
    can_wrap_logicals = is_unpatched_vpn_func(orig_logicals, "logicals")
    can_wrap_country = is_unpatched_vpn_func(orig_country_name, "country_name")

    hint_server = _hint_server_name() if can_wrap_logicals else None
    fast_cache = {}
    full_cache = None
    used_fast_for = None

    def lookup_matches(server_name):
        nonlocal full_cache
        if full_cache is not None:
            return [item for item in full_cache if isinstance(item, dict) and item.get("Name") == server_name]
        if server_name in fast_cache:
            return fast_cache[server_name]
        found = find_logical_server_fast(vpn.SERVER_LIST, server_name)
        if found is not None:
            fast_cache[server_name] = found
            return found
        full_cache = orig_logicals()
        if not isinstance(full_cache, list):
            return full_cache
        return [item for item in full_cache if isinstance(item, dict) and item.get("Name") == server_name]

    def fast_logicals():
        nonlocal full_cache, used_fast_for
        if full_cache is not None:
            return full_cache
        if hint_server is not None:
            if hint_server in fast_cache:
                used_fast_for = hint_server
                return fast_cache[hint_server]
            found = find_logical_server_fast(vpn.SERVER_LIST, hint_server)
            if found is not None:
                fast_cache[hint_server] = found
                used_fast_for = hint_server
                return found
        full_cache = orig_logicals()
        return full_cache

    if can_wrap_logicals:
        vpn.logicals = fast_logicals
    if can_wrap_country:
        vpn.country_name = country_lookup
    try:
        current = vpn.status()
        if (can_wrap_logicals and used_fast_for is not None
                and isinstance(current, dict) and current.get("server")
                and current["server"] != used_fast_for
                and is_unpatched_vpn_func(getattr(vpn, "locate", None), "locate")):
            hint_server = current["server"]
            vpn.locate(current)
    finally:
        if can_wrap_logicals:
            vpn.logicals = orig_logicals
        if can_wrap_country:
            vpn.country_name = orig_country_name

    if not isinstance(current, dict) or current.get("state") not in (
        "Connected", "Disconnected", "Connecting", "Dropped"
    ):
        raise SystemExit(78)
    if current["state"] == "Disconnected":
        # The CLI also returns Disconnected for unreadable or corrupt persistence.
        for path in (vpn.CONNECTION, vpn.WG_CONFIG):
            try:
                path.stat()
            except FileNotFoundError:
                continue
            raise RuntimeError("Inconsistent connection state")
        verify_no_tunnel()
        if not vpn.SETTINGS.exists() and not vpn.SERVER_LIST.exists():
            current["state"] = "NoLocalData"

    fields = ("state", "country", "city", "server", "load", "p2p")
    result = {key: current[key] for key in fields if key in current}
    if current["state"] == "Connected":
        result["ip"] = current.get("ip")
    # Only compare sessions when persistence and the WireGuard header agree.
    # Keep the raw session ID out of the JSON and the UI.
    if current["state"] in ("Connected", "Dropped"):
        try:
            persisted = json.loads(vpn.CONNECTION.read_text())
            identifier = persisted["connection_id"]
            with vpn.WG_CONFIG.open() as config:
                header = config.readline(128).strip()
                server_line = config.readline(128).strip()
            if (isinstance(identifier, str) and identifier and header == f"# Connection {identifier}"
                    and persisted["server"]["server_name"] == current.get("server")
                    and server_line == f"# Server {current.get('server')}"):
                import hashlib
                result["session"] = hashlib.sha256(identifier.encode()).hexdigest()
        except (OSError, ValueError, TypeError, KeyError):
            pass
    # Optional route metadata must never prevent displaying the primary state.
    try:
        if current.get("server"):
            if can_wrap_logicals:
                matches = lookup_matches(current["server"])
            else:
                matches = [item for item in vpn.logicals() if isinstance(item, dict) and item.get("Name") == current["server"]]
            server = matches[0] if len(matches) == 1 else None
            if server and type(server.get("Features")) is int:
                if type(server.get("Status")) in (int, bool):
                    result["available"] = server["Status"] != 0
                result["secureCore"] = bool(server["Features"] & vpn.SECURE_CORE_FEATURE)
                if result["secureCore"] and secure_route(server) and current.get("code") == server["ExitCountry"]:
                    result["entry"] = country_lookup(server["EntryCountry"])
    except (OSError, ValueError, TypeError, AttributeError, KeyError):
        pass

    result["helper"] = helper_state()
    # The CLI defaults these on missing data. Only report explicit settings.
    try:
        try:
            settings = json.loads(vpn.SETTINGS.read_text())
        except FileNotFoundError:
            # A first-time user with a server cache can choose an explicit level.
            settings = {}
        if type(settings.get("anonymous_crash_reports")) is bool:
            result["reports"] = settings["anonymous_crash_reports"]
        features = settings.get("features", {})
        level = features.get("netshield")
        if "netshield" not in features:
            result["netshieldUnset"] = True
        elif type(level) is int and vpn.settings().get("netshield") == level:
            result["netshield"] = level
        custom = settings.get("custom_dns", {}).get("enabled", False)
        if type(custom) is bool:
            result["customDNS"] = custom
    except (OSError, ValueError, TypeError, AttributeError):
        pass
    # Reading the large server cache just for the plan hint is opt-in.
    if sys.argv[1:] in (["--netshield"], ["--plan"]):
        try:
            tier = read_max_tier(vpn.SERVER_LIST)
            if type(tier) is int and tier >= 0:
                result["free"] = tier == 0
        except (OSError, ValueError, AttributeError):
            pass
    return result


def directory(secure=False, snapshot=None, country_lookup=None):
    # Read one snapshot. Calling servers() for each country would parse the
    # whole cache hundreds of times. Never send addresses or keys to Raycast.
    if snapshot is None:
        try:
            with vpn.SERVER_LIST.open("rb") as fh:
                updated = os.fstat(fh.fileno()).st_mtime
                data = json.loads(fh.read())
        except FileNotFoundError:
            return {"countries": [], "updated": None, "free": False}
    else:
        updated, data = snapshot
    if not isinstance(data, dict):
        raise ValueError("Unexpected server directory")
    tier = data["MaxTier"]
    logical_servers = data["LogicalServers"]
    if type(tier) is not int or tier < 0 or not isinstance(logical_servers, list):
        raise ValueError("Unexpected server directory")
    if secure and not tier:
        return {"countries": [], "updated": updated, "free": True}

    tor_flag = vpn.TOR_FEATURE
    sc_flag = vpn.SECURE_CORE_FEATURE
    p2p_flag = vpn.P2P_FEATURE
    stream_flag = vpn.STREAMING_FEATURE
    aliases = getattr(vpn, "ALIASES", {})
    if country_lookup is None:
        country_lookup = make_country_name()
    reg_fullmatch = REG_NAME_RE.fullmatch
    sc_fullmatch = SC_NAME_RE.fullmatch
    countries = {}

    if secure:
        names = {}
        for item in logical_servers:
            if isinstance(item, dict):
                item_name = item.get("Name")
                if isinstance(item_name, str):
                    names[item_name] = names.get(item_name, 0) + 1

    for item in logical_servers:
        if not isinstance(item, dict):
            continue
        item_status = item.get("Status")
        if item_status != 1 or (type(item_status) is not int and type(item_status) is not bool):
            continue
        flags = item.get("Features")
        if type(flags) is not int or flags < 0 or flags & tor_flag or bool(flags & sc_flag) != secure:
            continue
        item_tier = item.get("Tier")
        if type(item_tier) is not int or not 0 <= item_tier <= tier:
            continue
        code = item.get("ExitCountry")
        name = item.get("Name")
        if not isinstance(code, str) or not isinstance(name, str):
            continue
        if secure:
            entry = item.get("EntryCountry")
            if not isinstance(entry, str) or entry == code or names[name] != 1:
                continue
            match = sc_fullmatch(name)
            if match is None or match.group(1) != entry or match.group(2) != code:
                continue
        else:
            if len(code) != 2 or not name.startswith(code) or reg_fullmatch(name) is None:
                continue
        city = item.get("City")
        city_text = city.strip() if isinstance(city, str) and city.isprintable() else ""
        if secure and not city_text:
            continue
        group = countries.get(code)
        if group is None:
            group = {"code": code, "country": country_lookup(code),
                     "aliases": aliases.get(code, []), "servers": []}
            countries[code] = group
        load = item.get("Load")
        row = {
            "name": name, "city": city_text,
            "load": load if type(load) is int and 0 <= load <= 100 else None,
            "p2p": bool(flags & p2p_flag), "streaming": bool(flags & stream_flag),
            "smart": bool(item.get("HostCountry")),
        }
        if secure:
            row["entryCode"] = entry
            row["entry"] = country_lookup(entry)
        group["servers"].append(row)
    return {"countries": list(countries.values()), "updated": updated, "free": tier == 0}


def status_and_directory(secure=False):
    # Parse SERVER_LIST at most once across vpn.status(), status(), and directory(),
    # and share a single memoized country_name lookup across both phases.
    cache = {}
    country_lookup = make_country_name()

    def server_list():
        if "snapshot" not in cache:
            try:
                cache["snapshot"] = (
                    "ok",
                    vpn.SERVER_LIST.stat().st_mtime,
                    json.loads(vpn.SERVER_LIST.read_text()),
                )
            except FileNotFoundError:
                cache["snapshot"] = ("missing",)
            except (OSError, ValueError) as error:
                if blocked:
                    raise
                cache["snapshot"] = ("error", error)
        return cache["snapshot"]

    def cached_logicals():
        entry = server_list()
        if entry[0] != "ok" or not isinstance(entry[2], dict):
            return []
        rows = entry[2].get("LogicalServers")
        return rows if isinstance(rows, list) else []

    original_logicals = getattr(vpn, "logicals", None)
    if callable(original_logicals):
        vpn.logicals = cached_logicals
    try:
        info = status(country_lookup=country_lookup)
    finally:
        if callable(original_logicals):
            vpn.logicals = original_logicals

    if info.get("state") == "NoLocalData":
        return {"status": info, "directory": None}

    try:
        entry = server_list()
        if entry[0] == "error":
            raise entry[1]
        if entry[0] == "missing":
            catalog = {"countries": [], "updated": None, "free": False}
        else:
            catalog = directory(secure=secure, snapshot=(entry[1], entry[2]), country_lookup=country_lookup)
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        if blocked:
            raise
        return {"status": info, "directory": None, "directoryError": True}
    return {"status": info, "directory": catalog}


try:
    if sys.argv[1:] in (["--servers"], ["--secure-core"]):
        result = directory(secure=sys.argv[1] == "--secure-core")
    elif sys.argv[1:] in (["--status-servers"], ["--status-secure-core"]):
        result = status_and_directory(secure=sys.argv[1] == "--status-secure-core")
    else:
        result = status()
finally:
    if blocked:
        raise SystemExit(78)
print(json.dumps(result, separators=(",", ":")))
`;
