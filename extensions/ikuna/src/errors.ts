import { HELPER_MISSING_CODE, HELPER_MISSING_TITLE, TIMEOUT_CODE, TIMEOUT_TITLE } from "./helper";

export function titleFor(error: { code?: string }): string {
  switch (error.code) {
    case "blocked":
      return "Ikuna access is blocked";
    case "permission_denied":
      return "Ikuna denied this capability";
    case "confirmation_required":
      return "Ikuna needs approval";
    case TIMEOUT_CODE:
      return TIMEOUT_TITLE;
    case HELPER_MISSING_CODE:
      return HELPER_MISSING_TITLE;
    default:
      return "Ikuna could not complete the command";
  }
}
