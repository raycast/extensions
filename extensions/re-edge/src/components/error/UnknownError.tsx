import { useEffect } from "react";
import { Detail, showToast, Toast } from "@raycast/api";
import { DEFAULT_ERROR_TITLE } from "../../constants";
import { getUnknownErrorText } from "../../utils/messageUtils";

export function UnknownError() {
  useEffect(() => {
    showToast(Toast.Style.Failure, DEFAULT_ERROR_TITLE, "Something went wrong.");
  }, []);

  return <Detail markdown={getUnknownErrorText()} />;
}
