export type TunnelDirection = "L" | "R";

export type TunnelStatus = "stopped" | "connecting" | "running" | "failed";

/** Một mapping port của tunnel (có thể nhiều mapping trên cùng 1 server). */
export interface PortMapping {
  /** Cổng local (máy này) */
  local: number;
  /** Cổng phía remote (server) */
  remote: number;
  /** Chiều forward riêng của mapping này */
  direction: TunnelDirection;
}

/**
 * Cấu hình một SSH tunnel.
 * - mỗi port mapping có direction riêng và chạy trong CÙNG một ssh process.
 * - "L": `-L <local>:localhost:<remote>` — listen local, forward tới server.
 * - "R": `-R <remote>:localhost:<local>` — listen server, forward về local.
 */
export interface TunnelConfig {
  id: string;
  name: string;
  /** Dạng "user@host" */
  host: string;
  ports: PortMapping[];
  /** Đường dẫn tuyệt đối tới SSH private key riêng của tunnel này */
  keyPath: string;
  enabled: boolean;
  /** Số lần reconnect thất bại liên tiếp (reset khi connect thành công) */
  attempts: number;
  /**
   * Epoch ms — earliest time the next reconnect attempt may spawn (#8).
   * Persisted alongside `attempts` in the same updateTunnels merge write so
   * backoff survives the ~30s menu-bar relaunch (in-process timers die with
   * the process; on mount inside the window the tunnel simply doesn't spawn
   * this relaunch — the relaunch cadence IS the scheduler). Absent/expired →
   * normal spawn. Cleared whenever attempts resets to 0 (toggle-on, stable).
   */
  nextRetryAt?: number;
  /**
   * Last failure reason (#17) — surfaced on the menu-bar item tooltip and in
   * the give-up toast. Written in the SAME updateTunnels merge write as
   * attempts/nextRetryAt (persistAttempts — one RMW site, no second writer).
   * Cleared whenever the retry state resets (toggle-on, stable ≥20s, a
   * connection-relevant save). Absent = no recorded failure.
   */
  lastError?: string;
  /**
   * Set ONLY on corrupt-placeholder items (#12): the stored config item was
   * unreadable, this entry is a visible disabled stand-in so the user sees it
   * and its live ssh is not killed as an orphan. Never spawn/treat as a real
   * tunnel. Absent/undefined on all real tunnels.
   */
  corrupt?: string;
}

export interface TunnelRuntimeEvent {
  id: string;
  status: TunnelStatus;
  attempts: number;
  error?: string;
  /**
   * Epoch ms — when the backing ssh was spawned (own child: spawn/stabilized
   * emits) or recorded as started (adopted pid: PidRecord.startedAt). The UI
   * displays it as "up since …" while the status is running.
   */
  since?: number;
}
