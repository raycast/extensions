import { useCCUsageSessionCli } from "./useCCUsageSessionCli";
import { SessionData, ModelUsage } from "../types/usage-types";

type SessionUsageResult = {
  recentSessions: SessionData[];
  sessionCount: number;
  topModels: ModelUsage[];
  isLoading: boolean;
  error: Error | undefined;
  revalidate: () => void;
};

export const useSessionUsage = (): SessionUsageResult => {
  const { data: rawData, isLoading, error, revalidate } = useCCUsageSessionCli();

  return {
    recentSessions: rawData?.recentSessions ?? [],
    sessionCount: rawData?.sessionCount ?? 0,
    topModels: rawData?.topModels ?? [],
    isLoading,
    error,
    revalidate,
  };
};
