import type { ReactNode } from "react";
import type { AsyncLoadState } from "@/modules/shared/types";

export type FormAsyncLoadDescriptionsProps = AsyncLoadState &
  Readonly<{
    showNoRegionsEmpty?: boolean;
  }>;

export type FormAsyncLoadActionsProps = Readonly<{
  submit?: ReactNode;
}>;
