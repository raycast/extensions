// Turns what ssh printed into what went wrong and what to do about it. Pure.

export function explainSshError(
  stderr: string,
  exitCode: number | null,
): { title: string; advice: string; kind: string; retry: boolean } {
  const s = stderr.toLowerCase();
  const result = (title: string, advice: string, kind: string, retry = true) => ({ title, advice, kind, retry });
  if (s.includes("remote host identification has changed"))
    return result(
      "Host key changed",
      "It may have been reinstalled, or be another machine. Check before connecting.",
      "host-key-changed",
      false,
    );
  if (s.includes("host key verification failed"))
    return result(
      "Host key not trusted",
      "Open this machine in Terminal and verify its host key before connecting.",
      "host-key",
      false,
    );
  if (s.includes("tailnet policy does not permit you to ssh as user"))
    return result("SSH user not allowed", "Set the right username for this machine.", "username", false);
  if (/additional check|login\.tailscale\.com\/a\//i.test(stderr))
    return result(
      "Tailscale approval needed",
      "Approve this connection in Tailscale, then try again.",
      "tailscale-check",
      false,
    );
  if (s.includes("permission denied"))
    return result("Sign-in refused", "Check the username and make sure your SSH key is accepted.", "auth", false);
  if (s.includes("too many authentication failures"))
    return result(
      "Too many SSH keys tried",
      "Limit the keys offered by your SSH agent for this machine.",
      "auth",
      false,
    );
  if (s.includes("connection refused"))
    return result(
      "SSH connection refused",
      "Check that the SSH server is on. On a Mac, turn on Remote Login.",
      "refused",
    );
  if (s.includes("timed out during banner exchange"))
    return result("SSH setup timed out", "Try connecting again; the machine may be waking up.", "timeout");
  if (s.includes("timeout, server") && s.includes("not responding"))
    return result("SSH server timed out", "Check that the machine is reachable, then try again.", "timeout");
  if (s.includes("connection timed out") || s.includes("operation timed out"))
    return result("Connection timed out", "Check that the machine is online, then try again.", "timeout");
  if (s.includes("could not resolve hostname"))
    return result(
      "Machine name not found",
      "Check the name, then try again when this Mac is online or awake.",
      "resolve",
    );
  if (s.includes("no route to host"))
    return result("Machine unreachable", "Check that this Mac and the machine are on a working network.", "network");
  if (/connection (\S+ )*(closed|reset)\b/.test(s))
    return result("Connection interrupted", "Try connecting again.", "connection");
  if (s.includes("/bin/sh") && /not found|no such file/.test(s))
    return result("Remote shell missing", "Check that this machine has /bin/sh.", "remote-shell", false);
  if (/is not recognized as an internal|cannot find the path specified/.test(s)) return unsupported("Windows");
  if (exitCode === 0 && !stderr.trim())
    return result("Connection closed", "The machine ended the connection. Trying again.", "connection");
  const clean = stderr
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
  return result("SSH failed", clean || `SSH stopped unexpectedly (code ${exitCode ?? "?"}).`, "unknown");
}

export function unsupported(system: string) {
  return {
    title: `${system} is not supported yet`,
    advice: "Statglass reads Linux and macOS machines.",
    kind: "system",
    retry: false,
  };
}
