export interface Connection {
  name: string;
  status: string;
  /** Bytes received through this configuration since Tunnelblick was launched. */
  bytesIn: number;
  /** Bytes sent through this configuration since Tunnelblick was launched. */
  bytesOut: number;
}
