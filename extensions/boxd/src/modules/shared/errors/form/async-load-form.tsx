import { ActionPanel } from "@raycast/api";
import type {
  FormAsyncLoadActionsProps,
  FormAsyncLoadDescriptionsProps,
} from "@/modules/shared/errors/types";
import { NoRegionsFormDescription } from "@/modules/shared/errors/form/no-regions-form-description";

export function FormAsyncLoadDescriptions({
  error,
  loading,
  isEmpty,
  showNoRegionsEmpty = true,
}: FormAsyncLoadDescriptionsProps) {
  return (
    <>
      {showNoRegionsEmpty && !loading && !error && isEmpty && (
        <NoRegionsFormDescription />
      )}
    </>
  );
}

export function FormAsyncLoadActions({ submit }: FormAsyncLoadActionsProps) {
  return <ActionPanel>{submit}</ActionPanel>;
}
