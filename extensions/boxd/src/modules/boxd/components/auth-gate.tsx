import { Form, List } from "@raycast/api";
import type { ReactElement } from "react";
import { CredentialErrorView } from "@/modules/boxd/components/credential-error-view";
import { useAuth } from "@/modules/boxd/hooks/use-auth";
import type { AuthGateProps } from "@/modules/boxd/types/auth";

export function AuthGate({ children, view }: AuthGateProps): ReactElement {
  const { isVerified, error, isLoading, revalidate } = useAuth();

  if (error) {
    return <CredentialErrorView error={error} onRetry={revalidate} />;
  }

  if (!isVerified || isLoading) {
    if (view === "form") {
      return <Form isLoading />;
    }
    return <List isLoading />;
  }

  return children;
}
