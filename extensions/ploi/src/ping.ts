import { isIP } from "node:net";

const HOSTNAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/;

export const resolvePingTarget = (rawIpAddress?: string | null): string => {
  const trimmed = rawIpAddress?.trim() ?? "";
  const unbracketed = trimmed.startsWith("[") && trimmed.endsWith("]") ? trimmed.slice(1, -1) : trimmed;

  if (!unbracketed) {
    throw new Error("Server IP address is missing");
  }

  if (isIP(unbracketed) !== 0 || HOSTNAME_RE.test(unbracketed)) {
    return unbracketed;
  }

  throw new Error(`Invalid ping target "${rawIpAddress}"`);
};

export const pingCommand = (ipAddress?: string | null): string => {
  const target = resolvePingTarget(ipAddress);
  const binary = isIP(target) === 6 ? "ping6" : "ping";
  return `${binary} ${target}`;
};

export const pingCommandLabel = (ipAddress?: string | null): string => {
  try {
    return pingCommand(ipAddress);
  } catch {
    return ipAddress?.trim() ?? "";
  }
};
