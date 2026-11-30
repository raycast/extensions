export type AccessLogMessageType =
  "accessGranted" | "accessDenied" | "remoteAccessRequested" | "remoteAccessGranted" | "remoteAccessDenied";

export type AccessLogEntry = {
  id: string;
  timestamp: string;
  messageType: AccessLogMessageType | string;
  scope: { siteId: string; deviceId: string; personId?: string };
  data: {
    deviceName: string;
    personName?: string | null;
    operationName?: string | null;
    credential?: { type: string | null; cid: string | null; uid: string | null } | null;
  };
};

export type AccessLogPage = {
  entries: AccessLogEntry[];
  olderPageId?: string | null;
  newerPageId?: string | null;
};
