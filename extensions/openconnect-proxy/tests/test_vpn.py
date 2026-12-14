import json
import os
import select
import socket
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from assets import vpn

# Replace the gateway with a local PTY conversation and a disconnected VPNFD.
FAKE_GATEWAY = r"""
import os, shlex, socket, subprocess, sys
assert input("Password: ") == "dummy-password"
if os.environ["TEST_RESPONSE"] == "True":
    assert input("Response: ") == "123456"
a, b = socket.socketpair(socket.AF_UNIX, socket.SOCK_DGRAM)
env = dict(os.environ, VPNFD=str(b.fileno()), INTERNAL_IP4_ADDRESS="192.0.2.1",
           INTERNAL_IP4_MTU="1400", INTERNAL_IP4_DNS="192.0.2.2")
script = shlex.split(sys.argv[sys.argv.index("--script") + 1])
assert "dummy-password" not in sys.argv and "123456" not in sys.argv
with subprocess.Popen(script, pass_fds=(b.fileno(),), env=env) as proxy:
    try:
        print("CSTP connected.", flush=True)
        proxy.wait()
    finally:
        if proxy.poll() is None:
            proxy.terminate()
"""


class TestVPN(unittest.TestCase):
    def setUp(self):
        self.settings = {
            "gateway": "https://vpn.example.com:8443/team",
            "username": "alex",
            "port": "23456",
        }

    def test_preferences(self):
        argv, port = vpn.build_command(self.settings)
        self.assertEqual(port, 23456)
        self.assertEqual(argv[-1], self.settings["gateway"])
        self.assertTrue(argv[-2].endswith(" -D 23456"))
        self.assertIn("--user=alex", argv)
        self.assertFalse(any(arg.startswith("--authgroup") for arg in argv))
        argv, _ = vpn.build_command(dict(self.settings, authGroup="Team A"))
        self.assertIn("--authgroup=Team A", argv)

    def test_invalid_settings(self):
        for field, values in {
            "port": ["0", "1023", "65536", "1234 -g", "1.23"],
            "gateway": [
                "http://vpn.example.com",
                "--help",
                "https://example.com:99999",
                "https://example.com/?token=abc",
            ],
            "username": [" ", "user\nname"],
        }.items():
            for value in values:
                with (
                    self.subTest(field=field, value=value),
                    self.assertRaises(RuntimeError),
                ):
                    vpn.build_command({**self.settings, field: value})

    def test_prompts(self):
        self.assertFalse(vpn.next_prompt(b"Passwo", 0))
        self.assertTrue(vpn.next_prompt(b"login\r\nPassword: ", 0))
        self.assertTrue(vpn.next_prompt(b"Response:", 1))
        for phase in (1, 2):
            with self.assertRaises(RuntimeError):
                vpn.next_prompt(b"Password:", phase)

    def test_invalid_credentials(self):
        for payload in (
            r'{"password":"dummy","response":"123","useResponse":true}',
            r'{"password":"dummy\n","response":"123456"}',
        ):
            result = subprocess.run(
                [sys.executable, vpn.__file__],
                input=payload,
                check=False,
                capture_output=True,
                text=True,
                timeout=3,
            )
            self.assertEqual(result.returncode, 1)
            self.assertNotIn("dummy", result.stdout + result.stderr)

    def test_session(self):
        for use_response in (True, False):
            with self.subTest(use_response=use_response):
                self.run_session(use_response)

    def run_session(self, use_response):
        with tempfile.TemporaryDirectory(dir="/tmp") as home:
            env = dict(os.environ, HOME=home)
            base = Path(home) / ".ocp-raycast"
            base.mkdir(mode=0o700)
            with socket.socket(socket.AF_UNIX) as stale:
                stale.bind(str(base / "control"))
            with socket.socket() as probe:
                probe.bind(("127.0.0.1", 0))
                port = probe.getsockname()[1]

            def request(command):
                return subprocess.check_output(
                    [sys.executable, vpn.__file__, command],
                    env=env,
                    text=True,
                    timeout=4,
                ).strip()

            self.assertEqual(request("status"), "offline")
            fake = Path(home) / "openconnect"
            fake.write_text(f"#!{sys.executable}\n{FAKE_GATEWAY}")
            fake.chmod(0o700)
            env["TEST_RESPONSE"] = str(use_response)
            payload = {
                **self.settings,
                "port": str(port),
                "useResponse": use_response,
                "password": "dummy-password",
            }
            if use_response:
                payload["response"] = "123456"
            code = """
from assets import vpn
vpn.PREFIXES = (str(vpn.Path.home()), *vpn.PREFIXES)
assert vpn.find("openconnect") == str(vpn.Path.home() / "openconnect")
vpn.main()
"""
            with subprocess.Popen(
                [sys.executable, "-c", code],
                env=env,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                text=True,
            ) as session:
                try:
                    session.stdin.write(json.dumps(payload) + "\n")
                    session.stdin.close()
                    self.assertTrue(select.select([session.stdout], [], [], 6)[0])
                    self.assertEqual(session.stdout.readline(), "OK\n")
                    self.assertEqual(request("status"), f"connected {port}")
                    duplicate = subprocess.run(
                        [
                            sys.executable,
                            "-c",
                            "from assets import vpn; vpn.serve({}, [], 12345)",
                        ],
                        env=env,
                        check=False,
                        capture_output=True,
                        text=True,
                        timeout=3,
                    )
                    self.assertIn("Proxy already running", duplicate.stderr)
                    self.assertEqual(request("status"), f"connected {port}")
                    request("stop")
                    self.assertEqual(session.wait(timeout=5), 0)
                    self.assertEqual(request("status"), "offline")
                    self.assertFalse((base / "control").exists())
                finally:
                    if session.poll() is None:
                        session.kill()
