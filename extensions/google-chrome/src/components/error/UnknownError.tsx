import { Detail } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect } from "react";
import { DEFAULT_ERROR_TITLE } from "../../constants";

export function UnknownError({ error }: { error: Error }) {
  const message = error.message || "Something happened while trying to run your command";

  useEffect(() => {
    console.error(error);
    showFailureToast(error, { title: DEFAULT_ERROR_TITLE, message });
  }, [error, message]);

  const markdown = `
# 🚨 ${DEFAULT_ERROR_TITLE}

${message.replace(/^/gm, "    ")}

[![Google Chrome](https://www.google.com/chrome/static/images/chrome-logo-m100.svg)]()
`;

  return <Detail markdown={markdown} />;
}
