export type Location = {
  Country: string;
  CountryCode: string;
  City: string;
  CityCode: string;
  Latitude: number;
  Longitude: number;
  Priority: number;
};

export interface Service {
  name: string;
  addresses: string[];
  hostname: string;
  ports: string[];
  displayName?: string;
  type?: string;
}

export interface Device {
  self: boolean;
  key: string;
  name: string;
  userid: string;
  loginName?: string;
  dns: string;
  magicDNS: string;
  ipv4?: string;
  ipv6?: string;
  os: string;
  online: boolean;
  lastseen?: Date;
  exitnode: boolean;
  exitnodeoption: boolean;
  ssh?: boolean;
  tags?: string[];
  location?: Location;
}

export type StatusDevice = {
  ID: string;
  PublicKey: string;
  HostName: string;
  DNSName: string;
  OS: string;
  UserID: number;
  TailscaleIPs: string[];
  AllowedIPs: string[];
  Addrs: string[] | null;
  CurAddr: string;
  Relay: string;
  PeerRelay: string;
  RxBytes: number;
  TxBytes: number;
  Created: string;
  LastWrite: string;
  LastSeen: string;
  LastHandshake: string;
  Online: boolean;
  ExitNode: boolean;
  ExitNodeOption: boolean;
  Active: boolean;
  PeerAPIURL: string[] | null;
  TaildropTarget: number;
  NoFileSharingReason: string;
  InNetworkMap: boolean;
  InMagicSock: boolean;
  InEngine: boolean;
  Expired?: boolean;
  KeyExpiry?: string;
  sshHostKeys?: string[];
  Tags?: string[];
  Capabilities?: string[];
  CapMap?: Record<string, null | string[]>;
  Location?: Location;
};

export type StatusResponse = {
  Version: string;
  BackendState: BackendState;
  HaveNodeKey: boolean;
  AuthURL: string;
  TailscaleIPs: string[];
  Self: StatusDevice;
  Health: string[];
  MagicDNSSuffix: string;
  CurrentTailnet: {
    Name: string;
    MagicDNSSuffix: string;
    MagicDNSEnabled: boolean;
  };
  CertDomains: string[] | null;
  Peer: Record<string, StatusDevice>;
  User: Record<
    string,
    {
      ID: number;
      DisplayName: string;
      LoginName: string;
      ProfilePicURL?: string;
    }
  >;
  ClientVersion: null | unknown;
};

/** `tailscale netcheck --format json`, whose format Tailscale says is not stable. */
export type NetcheckResponse = {
  Now: string;
  UDP: boolean;
  IPv6: boolean;
  IPv4: boolean;
  IPv6CanSend: boolean;
  IPv4CanSend: boolean;
  OSHasIPv6: boolean;
  ICMPv4: boolean;
  MappingVariesByDestIP: boolean;
  UPnP: boolean;
  PMP: boolean;
  PCP: boolean;
  PreferredDERP: number;
  RegionLatency: Record<string, number>;
  RegionV4Latency: Record<string, number>;
  RegionV6Latency: Record<string, number>;
  GlobalV4Counters: Record<string, number>;
  GlobalV6Counters: Record<string, number> | null;
  GlobalV4: string;
  GlobalV6: string;
  CaptivePortal: boolean;
};

export type DerpRegion = {
  RegionID: number;
  RegionCode: string;
  RegionName: string;
  Latitude: number;
  Longitude: number;
  Nodes: DerpNode[];
};

type DerpNode = {
  Name: string;
  RegionID: number;
  HostName: string;
  IPv4: string;
  IPv6: string;
  CanPort80: boolean;
};

export type Derp = {
  id: string;
  code: string;
  name: string;
  latency: string | undefined;
  latencies: {
    v4: string | undefined;
    v6: string | undefined;
  };
  nodes: DerpNode[];
};

export type BackendState =
  "NoState" | "NeedsLogin" | "NeedsMachineAuth" | "Stopped" | "Starting" | "Running" | "InUseOtherUser";
