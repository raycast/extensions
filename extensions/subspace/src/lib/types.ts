// The JSON contract Subspace returns from its AppleScript commands (schema 1).

export type RemoteProtocol = "vnc" | "rdp";

export type HostIcon = "macbook" | "macmini" | "imac" | "macstudio" | "macpro" | "linux" | "windows" | "other";

export type Host = {
  id: string;
  name: string;
  address: string;
  port: number;
  protocol: RemoteProtocol;
  /** Empty when the host is not in a group. */
  group: string;
  icon: HostIcon;
  viewOnly: boolean;
  canWake: boolean;
};

export type SessionStatus = "connecting" | "connected" | "disconnected" | "failed";

export type Session = {
  /** Opaque; never equal to a host id by contract. */
  sessionId: string;
  /** Null for an ad hoc session whose host was not saved. */
  hostId: string | null;
  name: string;
  protocol: RemoteProtocol;
  status: SessionStatus;
  viewOnly: boolean;
};

export type HostsResponse = { schema: number; hosts: Host[] };
export type SessionsResponse = { schema: number; sessions: Session[] };
