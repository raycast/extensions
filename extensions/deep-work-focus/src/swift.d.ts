declare module "swift:../swift" {
  export function checkPermissions(): Promise<{ accessibility: boolean; automation: Record<string, string> }>;
  export function startDaemon(supportPath: string, requestId: string): Promise<boolean>;
  export function recoverDaemon(supportPath: string, sessionId: string): Promise<boolean>;
  export function runDaemonWorker(supportPath: string, mode: string, id: string): Promise<void>;
}
