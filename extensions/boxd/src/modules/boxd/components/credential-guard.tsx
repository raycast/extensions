import type { ReactElement } from "react";
import { CredentialFailureView } from "@/modules/boxd/components/credential-failure-view";
import type { CredentialError } from "@/modules/boxd/lib/auth/credential-error";

type CredentialGuardProps = Readonly<{
  failure: CredentialError | undefined;
  onRetry: () => void;
  children: ReactElement;
}>;

export function CredentialGuard({
  failure,
  onRetry,
  children,
}: CredentialGuardProps): ReactElement {
  if (failure) {
    return <CredentialFailureView failure={failure} onRetry={onRetry} />;
  }

  return children;
}
